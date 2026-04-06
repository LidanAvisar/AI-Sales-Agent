"""
FastAPI entry point for the Monday AI Sales Agent.

This module exposes the main API endpoints and orchestrates the agent flow
through its lifecycle, including company enrichment, discovery, planning,
building, explanation, refinement, and final CTA.

Key responsibilities:
- Initialize and configure the FastAPI application (CORS, metadata).
- Manage session state and step transitions.
- Route incoming user messages to the appropriate handler based on the current step.
- Coordinate async interactions with orchestrator services.
- Stream build progress via NDJSON for real-time UI updates.

Endpoints:
- POST /agent/step  → main interaction loop (stateful conversation)
- POST /agent/build → streaming build process
- GET  /health      → service health check

This file acts as the central controller connecting API requests,
agent state management, and business logic handlers.
"""

from __future__ import annotations

import json
import sys
import os
import uuid
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from dotenv import load_dotenv

load_dotenv()

sys.path.insert(0, os.path.dirname(__file__))
from tools.enrich import enrich_company
from state import State, initial_state
from orchestrator import (
    handle_discovery,
    handle_plan,
    handle_building,
    handle_explanation,
    handle_refinement,
    handle_cta,
)


# ── App setup ────────────────────────────────────────────────────────────────

app = FastAPI(
    title="Monday AI Sales Agent",
    description="AI-powered sales agent that builds monday.com boards.",
    version="0.9.2",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Request / Response models ─────────────────────────────────────────────────


class AgentStepRequest(BaseModel):
    state: Optional[dict[str, Any]] = None
    user_message: str


class UIAction(BaseModel):
    type: str = "noop"
    payload: Optional[dict[str, Any]] = None


class AgentStepResponse(BaseModel):
    state: dict[str, Any]
    agent_message: str
    ui_action: UIAction


# ── Helpers ───────────────────────────────────────────────────────────────────


def _ensure_state(raw: Optional[dict[str, Any]]) -> dict[str, Any]:
    if raw:
        return raw
    now        = datetime.now(timezone.utc).isoformat()
    session_id = str(uuid.uuid4())
    return dict(initial_state(session_id=session_id, started_at=now))


def _get_step(state: dict[str, Any]) -> str:
    return (state.get("session") or {}).get("current_step", "idle")


def _set_step(state: dict[str, Any], step: str) -> None:
    if "session" not in state or state["session"] is None:
        state["session"] = {}
    state["session"]["current_step"] = step


def _ensure_company(state: dict[str, Any]) -> dict[str, Any]:
    if "company" not in state or state["company"] is None:
        state["company"] = {}
    return state["company"]


# ── Step handlers ─────────────────────────────────────────────────────────────


def _handle_company(
    state: dict[str, Any], user_message: str
) -> tuple[dict[str, Any], str, UIAction]:
    company_name = user_message.strip()
    company = _ensure_company(state)
    company["name"] = company_name
    _set_step(state, "enrichment")
    agent_message = f"On it — let me look up **{company_name}** real quick… 🔍"
    return state, agent_message, UIAction(type="noop")


async def _handle_enrichment(
    state: dict[str, Any], _user_message: str
) -> tuple[dict[str, Any], str, UIAction]:
    company      = _ensure_company(state)
    company_name = company.get("name") or "your company"
    enrichment   = await enrich_company(company_name)

    if "enrichment" not in company or company["enrichment"] is None:
        company["enrichment"] = {}
    company["enrichment"].update(enrichment)
    company["enrichment"]["confirmed"] = False

    confidence = enrichment.get("confidence", 0.0)

    if confidence >= 0.6:
        _set_step(state, "wow_pending")
        agent_message = f"Found some info on **{company_name}** — does this look right?"
        ui_action = UIAction(
            type="show_wow_card",
            payload={
                "company_name":  company_name,
                "industry":      enrichment["industry"],
                "business_type": enrichment["business_type"],
                "size_hint":     enrichment["size_hint"],
                "confidence":    confidence,
            },
        )
    else:
        _set_step(state, "discovery_q1")
        state, agent_message, ui_action_dict = await handle_discovery(state, "", "idle")
        ui_action = UIAction(**ui_action_dict)

    return state, agent_message, ui_action


async def _handle_wow_confirmed(
    state: dict[str, Any], _user_message: str
) -> tuple[dict[str, Any], str, UIAction]:
    company = _ensure_company(state)
    if "enrichment" not in company or company["enrichment"] is None:
        company["enrichment"] = {}
    company["enrichment"]["confirmed"] = True
    _set_step(state, "discovery_q1")
    state, agent_message, ui_action_dict = await handle_discovery(state, "", "idle")
    return state, agent_message, UIAction(**ui_action_dict)


async def _handle_wow_edit(
    state: dict[str, Any], user_message: str
) -> tuple[dict[str, Any], str, UIAction]:
    import json as _json

    company = _ensure_company(state)
    if "enrichment" not in company or company["enrichment"] is None:
        company["enrichment"] = {}

    try:
        corrections = _json.loads(user_message)
        if "industry"      in corrections: company["enrichment"]["industry"]      = corrections["industry"]
        if "size_hint"     in corrections: company["enrichment"]["size_hint"]     = corrections["size_hint"]
        if "business_type" in corrections: company["enrichment"]["business_type"] = corrections["business_type"]
    except (_json.JSONDecodeError, TypeError):
        pass

    company["enrichment"]["confirmed"] = True
    _set_step(state, "discovery_q1")
    state, agent_message, ui_action_dict = await handle_discovery(state, "", "idle")
    return state, agent_message, UIAction(**ui_action_dict)


# ── Routes ─────────────────────────────────────────────────────────────────────


@app.post("/agent/step", response_model=AgentStepResponse)
async def agent_step(body: AgentStepRequest) -> AgentStepResponse:
    state        = _ensure_state(body.state)
    current_step = _get_step(state)

    if current_step == "company":
        state, agent_message, ui_action = _handle_company(state, body.user_message)

    elif current_step == "enrichment":
        state, agent_message, ui_action = await _handle_enrichment(state, body.user_message)

    elif current_step == "wow_pending" and body.user_message.strip().lower() == "confirmed":
        state, agent_message, ui_action = await _handle_wow_confirmed(state, body.user_message)

    elif current_step == "wow_pending" and body.user_message.strip().startswith("{"):
        state, agent_message, ui_action = await _handle_wow_edit(state, body.user_message)

    elif current_step.startswith("discovery_q"):
        state, agent_message, ui_action_dict = await handle_discovery(state, body.user_message, current_step)
        ui_action = UIAction(**ui_action_dict)

    elif current_step in ("plan", "plan_adjustment"):
        state, agent_message, ui_action_dict = await handle_plan(state, body.user_message, current_step)
        ui_action = UIAction(**ui_action_dict)

    elif current_step == "explanation":
        state, agent_message, ui_action_dict = await handle_explanation(state)
        ui_action = UIAction(**ui_action_dict)

    elif current_step == "refinement":
        state, agent_message, ui_action_dict = await handle_refinement(state, body.user_message)
        ui_action = UIAction(**ui_action_dict)

    elif current_step == "cta":
        state, agent_message, ui_action_dict = await handle_cta(state, body.user_message)
        ui_action = UIAction(**ui_action_dict)

    else:
        agent_message = (
            f"[STUB] You said: '{body.user_message}' "
            f"(step={current_step}) — real logic coming soon."
        )
        ui_action = UIAction(type="noop")

    return AgentStepResponse(
        state=state,
        agent_message=agent_message,
        ui_action=ui_action,
    )


@app.post("/agent/build")
async def agent_build(body: AgentStepRequest) -> StreamingResponse:
    state = _ensure_state(body.state)

    async def event_stream():
        async for (updated_state, agent_message, ui_action_dict) in handle_building(state):
            event = {
                "state":         updated_state,
                "agent_message": agent_message,
                "ui_action":     ui_action_dict,
            }
            yield json.dumps(event) + "\n"

    return StreamingResponse(
        event_stream(),
        media_type="application/x-ndjson",
        headers={
            "Cache-Control":     "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "phase": "11.0"}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
