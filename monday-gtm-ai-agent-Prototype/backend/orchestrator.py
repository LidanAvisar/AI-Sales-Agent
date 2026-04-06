"""
Core orchestration layer for the Monday AI Sales Agent

This module manages the agent workflow across the full user journey, including
discovery, plan generation, board building, explanation, refinement, and CTA.

Key responsibilities:
- Control step by step progression of the conversation flow.
- Store and update user answers and session state.
- Generate and resolve discovery questions, including dynamic industry specific options.
- Coordinate plan creation and board building logic through external tools.
- Handle refinement requests and prepare follow-up UI actions for the frontend.
- Manage transitions between agent and keep the experience stateful and consistent.

This file acts as the central workflow controller between the API layer,
session state, LLM-powered logic, and monday.com integration tools.
"""

from __future__ import annotations

import json
import os
import re
from typing import Any, AsyncGenerator

from state import State

# ── Persona ───────────────────────────────────────────────────────────────────

AGENT_NAME  = "Noa"
AGENT_TITLE = "Sales Representative"

# ── Discovery question definitions ───────────────────────────────────────────
#
# `options` here are the FALLBACK options used when no company context is
# available yet (e.g. q2 is asked before enrichment completes).  Once we have
# an industry, _get_dynamic_options_async() replaces them with LLM-generated chips.

DISCOVERY_QUESTIONS: dict[str, dict] = {
    "q1": {
        "key":       "description",
        "store_in":  "company",
        "text":      "Quick one — what does your company do? (One line is fine!)",
        "options":   None,
        "free_text": True,
        # No followup for q1 — the WOW card / enrichment already handles the warm-up
    },
    "q2": {
        "key":       "team_type",
        "store_in":  "discovery",
        "text":      "Which team will be using this board?",
        "options":   ["Sales", "Marketing", "Dev / Product", "Operations", "Other"],
        "free_text": True,
        "followup": (
            "Got it — I'll make sure the board is tailored for that team. "
            "One more quick question:"
        ),
    },
    "q3": {
        "key":       "use_case",
        "store_in":  "discovery",
        "text":      "What's the main thing you're trying to manage?",
        "options":   [
            "Client projects",
            "Sales pipeline",
            "Internal tasks",
            "Events",
            "Other",
        ],
        "free_text": True,
        "followup": (
            "Great choice — that's exactly what monday.com is built for. "
            "Last question before I start building:"
        ),
    },
    "q4": {
        "key":       "pain_point",
        "store_in":  "discovery",
        "text":      "What's the biggest challenge your team faces right now?",
        "options":   [
            "No visibility",
            "Things fall through the cracks",
            "Too many tools",
            "Hard to track progress",
            "Other",
        ],
        "free_text": True,
        "followup": (
            "I hear you — that's a really common pain point, and we can absolutely address it. "
            "Just one more thing:"
        ),
    },
    "q5": {
        "key":       "team_size",
        "store_in":  "discovery",
        "text":      "Roughly how many people are on the team?",
        "options":   ["1-5", "6-20", "21-100", "100+"],
        "free_text": False,
        "followup": (
            "Perfect — team size helps me set the right permissions and automation scope. "
            "Alright:"
        ),
    },
}

QUESTION_ORDER = ["q1", "q2", "q3", "q4", "q5"]


# ── Static fallback option tables ─────────────────────────────────────────────
#   Expanded to cover many more verticals than before.
#   Used when the LLM call fails or no API key is present.

_FALLBACK_USE_CASES: dict[str, list[str]] = {
    "SaaS":            ["Customer onboarding", "Sprint planning", "Sales pipeline", "Other"],
    "Agency":          ["Client projects", "Campaign tracking", "Resource planning", "Other"],
    "E-commerce":      ["Product launches", "Inventory tracking", "Marketing calendar", "Other"],
    "Healthcare":      ["Patient intake", "Compliance tracking", "Staff scheduling", "Other"],
    "Fintech":         ["Deal pipeline", "Regulatory tasks", "Client onboarding", "Other"],
    "Real Estate":     ["Property listings", "Deal pipeline", "Client follow-ups", "Other"],
    "Education":       ["Course planning", "Student tracking", "Staff tasks", "Other"],
    "Manufacturing":   ["Production tracking", "Quality control", "Supplier management", "Other"],
    "Legal":           ["Matter management", "Contract lifecycle", "Billing & invoicing", "Other"],
    "Consulting":      ["Client engagements", "Deliverable tracking", "Resource allocation", "Other"],
    "Retail":          ["Merchandising calendar", "Store operations", "Vendor management", "Other"],
    "Logistics":       ["Shipment tracking", "Fleet management", "Warehouse ops", "Other"],
    "Construction":    ["Project milestones", "Subcontractor management", "Compliance", "Other"],
    "Non-profit":      ["Grant tracking", "Volunteer coordination", "Program management", "Other"],
    "Media":           ["Content calendar", "Production tracking", "Rights management", "Other"],
    "Hospitality":     ["Booking management", "Event planning", "Staff scheduling", "Other"],
    "Pharma":          ["Clinical trial tracking", "Regulatory submissions", "R&D pipeline", "Other"],
    "Insurance":       ["Claims management", "Policy renewals", "Compliance tracking", "Other"],
}

_FALLBACK_PAIN_POINTS: dict[str, list[str]] = {
    "SaaS":          ["Churn risk not visible", "Sprints slip", "Too many Slack threads", "Other"],
    "Agency":        ["Client scope creep", "Missed deadlines", "Too many tools", "Other"],
    "E-commerce":    ["Inventory surprises", "Campaign delays", "No single source of truth", "Other"],
    "Healthcare":    ["Compliance gaps", "Staff coordination", "Paper-based processes", "Other"],
    "Legal":         ["Deadlines missed", "Matter status unclear", "Billing leakage", "Other"],
    "Consulting":    ["Scope creep", "Utilisation hard to track", "Client updates manual", "Other"],
    "Construction":  ["Cost overruns", "Subcontractor coordination", "Document chaos", "Other"],
    "Logistics":     ["No real-time visibility", "Manual status updates", "Delays not flagged", "Other"],
    "Non-profit":    ["Grant deadlines missed", "Volunteer drop-off", "Reporting burden", "Other"],
    "Manufacturing": ["Production delays", "Quality escapes", "Supplier lead times", "Other"],
    "Retail":        ["Stockouts", "Vendor communication", "Campaign misalignment", "Other"],
    "Fintech":       ["Regulatory deadlines", "Deal visibility", "Client onboarding lag", "Other"],
}

_FALLBACK_TEAM_TYPES: dict[str, list[str]] = {
    "SaaS":          ["Engineering", "Customer Success", "Sales", "Product", "Other"],
    "Agency":        ["Account Management", "Creative", "Strategy", "Operations", "Other"],
    "Legal":         ["Associates", "Partners", "Billing", "Compliance", "Other"],
    "Healthcare":    ["Clinical", "Admin", "Compliance", "IT", "Other"],
    "Construction":  ["Project Management", "Site Operations", "Finance", "Procurement", "Other"],
    "Manufacturing": ["Production", "Quality", "Supply Chain", "Engineering", "Other"],
    "Non-profit":    ["Programs", "Fundraising", "Volunteers", "Communications", "Other"],
}


# ── Phase 11 (b): LLM-generated dynamic discovery options ─────────────────────


async def _llm_discovery_options(
    qid: str,
    state: dict[str, Any],
) -> list[str] | None:
    """
    Ask Claude (Haiku — fast & cheap) to produce 4 industry-specific quick-reply
    chips for the given discovery question id.

    Context sent to the model:
      company name, industry, business type, description, team type (if known).

    Result is cached in state["session"]["dynamic_options"][qid] so the LLM is
    only called ONCE per question per session, even if handle_discovery is
    called multiple times.

    Returns a validated list of 3-4 strings ending with "Other", or None on
    any failure so the caller can silently fall back to the static table.
    """
    # ── Cache check ───────────────────────────────────────────────────────────
    session = state.setdefault("session", {})
    cache   = session.setdefault("dynamic_options", {})
    if qid in cache:
        return cache[qid]

    # ── Context extraction ────────────────────────────────────────────────────
    company    = state.get("company")      or {}
    enrichment = company.get("enrichment") or {}
    disc       = state.get("discovery")   or {}

    industry      = (enrichment.get("industry")      or "").strip()
    business_type = (enrichment.get("business_type") or "").strip()
    company_name  = (company.get("name")             or "").strip()
    description   = (company.get("description")      or "").strip()
    team_type     = (disc.get("team_type")            or "").strip()

    # Need at least one signal to personalise
    if not (industry or business_type or description):
        return None

    # ── Question-specific task description ────────────────────────────────────
    task_by_qid = {
        "q2": (
            "Generate exactly 4 short team-name options (2-4 words each) for the most likely "
            "internal teams to use a work-management tool at this company. "
            "The last item MUST be exactly: Other"
        ),
        "q3": (
            "Generate exactly 4 short use-case labels (2-5 words each) for the most common "
            "things this type of company tracks on a work-management board. "
            "Be specific to the industry. The last item MUST be exactly: Other"
        ),
        "q4": (
            "Generate exactly 4 short pain-point labels (3-6 words each) for the most common "
            "operational challenges this type of company faces day-to-day. "
            "Be specific to the industry — avoid generic phrases. "
            "The last item MUST be exactly: Other"
        ),
    }

    if qid not in task_by_qid:
        return None

    system_prompt = (
        "You are a B2B sales intelligence assistant specialised in understanding "
        "how different types of companies work.\n\n"
        "Return ONLY a JSON array of strings — no explanation, no markdown fences, "
        "no surrounding text.\n"
        "Rules:\n"
        "  - Exactly 4 items\n"
        "  - Last item must be exactly the string: Other\n"
        "  - Each label is short (6 words max), title-case, industry-specific\n"
        "  - No duplicates, no trailing punctuation\n"
        'Example output: ["Matter Management", "Contract Lifecycle", "Billing & Invoicing", "Other"]'
    )

    user_prompt = (
        f"Company: {company_name}\n"
        f"Industry: {industry}\n"
        f"Business type: {business_type}\n"
        f"Description: {description}\n"
        + (f"Team using the board: {team_type}\n" if team_type else "")
        + f"\nTask: {task_by_qid[qid]}"
    )

    # ── API call ──────────────────────────────────────────────────────────────
    api_key = os.getenv("ANTHROPIC_API_KEY", "")
    if not api_key:
        return None

    try:
        import httpx
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.post(
                "https://api.anthropic.com/v1/messages",
                headers={
                    "x-api-key":         api_key,
                    "anthropic-version":  "2023-06-01",
                    "content-type":       "application/json",
                },
                json={
                    "model":      "claude-haiku-4-5-20251001",
                    "max_tokens": 150,
                    "system":     system_prompt,
                    "messages":   [{"role": "user", "content": user_prompt}],
                },
            )

        data = resp.json()
        raw  = (data.get("content") or [{}])[0].get("text", "").strip()

        # Strip accidental markdown fences
        raw = re.sub(r"```[a-z]*\n?", "", raw).replace("```", "").strip()

        options: list = json.loads(raw)

        # Validate
        if not (isinstance(options, list) and len(options) >= 2):
            return None
        if not all(isinstance(o, str) and o.strip() for o in options):
            return None

        cleaned = [o.strip().strip("'\"") for o in options if o.strip()]

        # Guarantee "Other" as last item
        cleaned = [o for o in cleaned if o.lower() != "other"]
        cleaned.append("Other")

        # Cap at 4 options total
        if len(cleaned) > 4:
            cleaned = cleaned[:3] + ["Other"]

        cache[qid] = cleaned
        print(f"[_llm_discovery_options] qid={qid} generated: {cleaned}")
        return cleaned

    except Exception as exc:
        print(f"[_llm_discovery_options] qid={qid} error: {exc}")
        return None


# ── Unified async option resolver (LLM → static fallback → None) ──────────────


async def _get_dynamic_options_async(
    qid: str,
    state: dict[str, Any],
) -> list[str] | None:
    """
    Try LLM-generated options first; fall back to the static industry tables.
    Returns None if nothing is available so the caller keeps the hardcoded defaults.
    """
    llm_opts = await _llm_discovery_options(qid, state)
    if llm_opts:
        return llm_opts

    return _get_static_fallback_options(qid, state)


def _get_static_fallback_options(qid: str, state: dict[str, Any]) -> list[str] | None:
    """Synchronous static lookup — used by get_next_question() and as async fallback."""
    industry = (
        ((state.get("company") or {}).get("enrichment") or {}).get("industry") or ""
    ).strip()
    if not industry:
        return None
    if qid == "q2":
        return _FALLBACK_TEAM_TYPES.get(industry)
    if qid == "q3":
        return _FALLBACK_USE_CASES.get(industry)
    if qid == "q4":
        return _FALLBACK_PAIN_POINTS.get(industry)
    return None


# Kept for any remaining sync callers
def _get_dynamic_options(qid: str, state: dict[str, Any]) -> list[str] | None:
    return _get_static_fallback_options(qid, state)


# ── Skip logic ────────────────────────────────────────────────────────────────


def _should_skip(qid: str, state: dict[str, Any]) -> bool:
    if qid == "q1":
        enrichment = (state.get("company") or {}).get("enrichment") or {}
        return bool(enrichment.get("confirmed"))

    if qid == "q5":
        enrichment = (state.get("company") or {}).get("enrichment") or {}

        
        confirmed = bool(enrichment.get("confirmed"))
        if not confirmed:
            return False   # always ask if the WOW card was never confirmed

        raw_hint = enrichment.get("size_hint")          # may be None
        if not raw_hint:                                 # None or ""
            return False
        specific = str(raw_hint).strip().lower() not in ("", "unknown")
        return specific  # True only when hint is a real, usable value

    return False


# ── Completeness check ────────────────────────────────────────────────────────


def _is_discovery_complete(state: dict[str, Any]) -> bool:
    disc       = state.get("discovery") or {}
    enrichment = (state.get("company") or {}).get("enrichment") or {}

    disc_team_size = disc.get("team_size")
    disc_size_ok   = (
        disc_team_size is not None and
        str(disc_team_size).strip().lower() not in ("", "unknown")
    )

    enrichment_confirmed = bool(enrichment.get("confirmed"))
    raw_hint             = enrichment.get("size_hint")
    enrichment_size_ok   = (
        enrichment_confirmed and
        bool(raw_hint) and
        str(raw_hint).strip().lower() not in ("", "unknown")
    )

    size_known = disc_size_ok or enrichment_size_ok

    complete = bool(
        disc.get("team_type") and
        disc.get("use_case")  and
        disc.get("pain_point") and
        size_known
    )


    if complete and not disc_size_ok and enrichment_size_ok:
        state.setdefault("discovery", {})["team_size"] = raw_hint

    return complete


# ── Next question finder (sync — async options resolved in handle_discovery) ──


def get_next_question(state: dict[str, Any]) -> dict[str, Any] | None:
    disc    = state.get("discovery") or {}
    company = state.get("company")   or {}

    def _team_size_answered() -> bool:
        val = disc.get("team_size")
        if val is None:
            return False
        return str(val).strip().lower() not in ("", "unknown")

    answered = {
        "q1": bool(company.get("description")),
        "q2": bool(disc.get("team_type")),
        "q3": bool(disc.get("use_case")),
        "q4": bool(disc.get("pain_point")),
        "q5": _team_size_answered(),
    }

    for qid in QUESTION_ORDER:
        if answered[qid]:
            continue
        if _should_skip(qid, state):
            continue
        q = DISCOVERY_QUESTIONS[qid].copy()
        q["id"] = qid
        # Apply static fallback synchronously; async LLM options are layered in
        # handle_discovery() before the UI action is sent.
        static_opts = _get_static_fallback_options(qid, state)
        if static_opts:
            q["options"] = static_opts
        return q

    return None


# ── Answer storage ────────────────────────────────────────────────────────────


def store_answer(qid: str, answer: str, state: dict[str, Any]) -> dict[str, Any]:
    q        = DISCOVERY_QUESTIONS[qid]
    key      = q["key"]
    store_in = q["store_in"]
    if store_in == "company":
        state.setdefault("company", {})[key] = answer
    elif store_in == "discovery":
        state.setdefault("discovery", {})[key] = answer
    return state


# ── Entity name extraction ──────────────────────────────────────

_CARRIER_PATTERNS: list[re.Pattern] = [
    # "add a column called X" / "a new column named X" / "column titled X"
    re.compile(
        r"^(?:please\s+)?(?:add\s+)?(?:a\s+)?(?:new\s+)?(?:column|group|stage|field|status)\s+"
        r"(?:called|named|titled|labelled?|with\s+(?:the\s+)?name)\s+['\"]?(.+?)['\"]?\s*$",
        re.IGNORECASE,
    ),
    # "rename it to X" / "change it to X" / "call it X"
    re.compile(
        r"^(?:please\s+)?(?:rename|change|call)\s+(?:it|this|the\s+\w+)\s+to\s+['\"]?(.+?)['\"]?\s*$",
        re.IGNORECASE,
    ),
    # "just call it X" / "name it X"
    re.compile(
        r"^(?:just\s+)?(?:call|name)\s+it\s+['\"]?(.+?)['\"]?\s*$",
        re.IGNORECASE,
    ),
    # "something called X" / "something named X" (catch-all after short prefix)
    re.compile(
        r"^.{0,30}\s+(?:called|named)\s+['\"]?(.+?)['\"]?\s*$",
        re.IGNORECASE,
    ),
    # Strip surrounding quotes if the LLM wrapped the name in them
    re.compile(r"^['\"](.+?)['\"]$"),
]


def _extract_entity_name(raw: str) -> str:
    """
    Return only the intended entity name from a potentially noisy string.

    Examples
    --------
    "add a column called Lidan"   -> "Lidan"
    "Priority"                    -> "Priority"   (no carrier, returned as-is)
    "'Due Date'"                  -> "Due Date"   (quotes stripped)
    """
    value = (raw or "").strip()
    for pattern in _CARRIER_PATTERNS:
        m = pattern.match(value)
        if m:
            extracted = m.group(1).strip().strip("'\"")
            if extracted:
                return extracted
    return value


# ── Step handler: discovery (Phase 3 + Phase 11) ─────────────────────────────


async def handle_discovery(
    state: dict[str, Any],
    user_message: str,
    current_step: str,
) -> tuple[dict[str, Any], str, dict]:
    """
    Discovery flow with empathic check-ins and LLM-personalised quick-reply chips.

    Flow:
      1. Record the user's answer for the current step.
      2. Check if discovery is complete -> hand off to plan.
      3. Find the next unanswered question.
      4. Resolve dynamic options asynchronously (LLM -> static fallback).
      5. Build agent message with optional empathy prefix.
      6. Return state + message + ui_action{ask_question}.
    """
    # 1. Record answer
    just_answered_qid: str | None = None
    if current_step.startswith("discovery_q"):
        qid = current_step.replace("discovery_", "")
        if qid in DISCOVERY_QUESTIONS:
            state             = store_answer(qid, user_message.strip(), state)
            just_answered_qid = qid

            if qid == "q1":
                state.setdefault("session", {})["dynamic_options"] = {}

    # 2. Completeness check
    if _is_discovery_complete(state):
        state.setdefault("session", {})["current_step"] = "plan"
        pain_point = (state.get("discovery") or {}).get("pain_point", "your challenges")
        return state, (
            f"That's everything I need — thank you for sharing! "
            f"I have a really clear picture of your team now. \U0001f64f\n\n"
            f"I'm going to design a board specifically around **{pain_point}**. "
            f"Give me a moment while I put it together\u2026 \U0001f6e0\ufe0f"
        ), {"type": "noop"}

    # 3. Next question
    next_q = get_next_question(state)
    if next_q is None:
        state.setdefault("session", {})["current_step"] = "plan"
        return state, "All set — building your plan now!", {"type": "noop"}

    state.setdefault("session", {})["current_step"] = f"discovery_{next_q['id']}"

    # 4. Resolve LLM-personalised options (may return None -> keep static fallback)
    dynamic_opts = await _get_dynamic_options_async(next_q["id"], state)
    if dynamic_opts:
        next_q["options"] = dynamic_opts

    # 5. Build message
    next_question_text = next_q["text"]
    followup_prefix    = ""
    if just_answered_qid and just_answered_qid in DISCOVERY_QUESTIONS:
        followup_prefix = DISCOVERY_QUESTIONS[just_answered_qid].get("followup", "")

    agent_message = (
        f"{followup_prefix}\n\n{next_question_text}"
        if followup_prefix else next_question_text
    )

    # 6. UI action
    ui_action = {
        "type": "ask_question",
        "payload": {
            "question_id":   next_q["id"],
            "question_text": next_question_text,
            "options":       next_q.get("options"),
            "free_text":     next_q.get("free_text", True),
        },
    }

    return state, agent_message, ui_action


# ── Strategic plan narration ──────────────────────────────────────────────────


def _build_plan_intro(plan: dict[str, Any], state: dict[str, Any]) -> str:
    board_name  = plan.get("board_name", "your board")
    columns     = plan.get("columns")     or []
    groups      = plan.get("groups")      or []
    automations = plan.get("automations") or []
    discovery   = state.get("discovery")  or {}
    pain_point  = discovery.get("pain_point", "")

    reasoned_cols = [c for c in columns if c.get("reason")][:2]
    parts: list[str] = []

    if pain_point:
        parts.append(f"I've designed **{board_name}** specifically to tackle **{pain_point}**.")
    else:
        parts.append(f"Here's your personalised plan for **{board_name}**.")

    if reasoned_cols:
        col_highlights = " and ".join(
            f'the **{c["name"]}** column ({c["reason"].rstrip(".")})'
            for c in reasoned_cols
        )
        parts.append(f"I've added {col_highlights}.")

    if len(groups) >= 3:
        group_names = [
            g.get("name") or g.get("title")
            for g in groups[:3]
            if g.get("name") or g.get("title")
        ]
        if group_names:
            parts.append(
                f"The board flows through {', '.join(group_names)} — "
                f"so nothing falls through the cracks."
            )

    if automations:
        auto      = automations[0]
        auto_name = auto.get("name") or auto.get("trigger") or "an automation"
        parts.append(f"I've also planned **{auto_name}** to reduce manual follow-up work.")

    parts.append("Does this feel right for your team's workflow? \U0001f60a")
    return "  \n".join(parts)


# ── Step handler: plan generation  ──────────────────────────────────


async def handle_plan(
    state: dict[str, Any],
    user_message: str,
    current_step: str,
) -> tuple[dict[str, Any], str, dict]:
    from tools.plan import generate_plan

    if user_message.strip().lower() == "approved":
        state.setdefault("plan", {})["approved"] = True
        state.setdefault("session", {})["current_step"] = "building"
        return state, (
            "Wonderful — let's build it! \U0001f680 "
            "I'm setting up your board right now. This will only take a moment\u2026"
        ), {"type": "noop"}

    if current_step == "plan_adjustment":
        plan = await generate_plan(state, feedback=user_message.strip())
        state.setdefault("plan", {}).update(plan)
        state.setdefault("session", {})["current_step"] = "plan_adjustment"
        return state, (
            "I've updated the plan based on your feedback. "
            "Are you comfortable with this structure, or should we adjust anything else before we build? \U0001f60a"
        ), _plan_ui_action(state)

    if current_step == "plan" and user_message.strip():
        plan = await generate_plan(state, feedback=user_message.strip())
        state.setdefault("plan", {}).update(plan)
        state.setdefault("session", {})["current_step"] = "plan_adjustment"
        return state, (
            "Good call — I've revised it. "
            "How does this look to you? Are you happy to go ahead, or shall we tweak further? \U0001f60a"
        ), _plan_ui_action(state)

    # Fresh plan generation
    plan = await generate_plan(state)
    state.setdefault("plan", {}).update(plan)
    state.setdefault("session", {})["current_step"] = "plan"
    return state, _build_plan_intro(plan, state), _plan_ui_action(state)


def _plan_ui_action(state: dict[str, Any]) -> dict:
    company    = state.get("company")      or {}
    enrichment = company.get("enrichment") or {}
    discovery  = state.get("discovery")   or {}
    plan       = state.get("plan")        or {}

    return {
        "type": "show_plan_card",
        "payload": {
            "company_name":        company.get("name"),
            "company_description": company.get("description") or enrichment.get("industry"),
            "industry":            enrichment.get("industry"),
            "team_type":           discovery.get("team_type"),
            "use_case":            discovery.get("use_case"),
            "pain_point":          discovery.get("pain_point"),
            "team_size":           discovery.get("team_size") or enrichment.get("size_hint"),
            "board_name":          plan.get("board_name"),
            "rationale":           plan.get("rationale"),
            "template":            plan.get("template"),
            "columns":             plan.get("columns", []),
            "groups":              plan.get("groups", []),
            "sample_items":        plan.get("sample_items", []),
            "automations":         plan.get("automations", []),
        },
    }


# ── Step handler: board building ───────────────────────────────────


def _build_final_message(board_name: str, automations: list[dict]) -> str:
    base = (
        f"Your board **{board_name}** is live! \U0001f389 "
        "Columns, groups, and sample items — all set up exactly as we planned together."
    )
    if automations:
        names = ", ".join(f'"{a["name"]}"' for a in automations if a.get("name"))
        return base + (
            f" One quick note: monday.com doesn't support adding automations via the API, "
            f"so the {len(automations)} automation{'s' if len(automations) != 1 else ''} "
            f"({names}) need to be set up manually — the guide on the right walks you through it."
        )
    return base + " Head over to monday.com whenever you're ready!"


async def handle_building(
    state: dict[str, Any],
) -> AsyncGenerator[tuple[dict[str, Any], str, dict], None]:
    from tools.monday import create_monday_board
    from tools.monday_refinement import COLUMN_TYPE_MAP

    workspace_id = os.getenv("MONDAY_WORKSPACE_ID", "")
    plan         = state.get("plan") or {}
    automations: list[dict] = plan.get("automations") or []

    if plan.get("columns"):
        for col in plan["columns"]:
            raw        = (col.get("type") or col.get("column_type") or "text").lower()
            col["type"] = COLUMN_TYPE_MAP.get(raw, raw)

    if not workspace_id:
        state.setdefault("session", {})["current_step"] = "explanation"
        yield (
            state,
            "\u26a0\ufe0f MONDAY_WORKSPACE_ID is not configured. Please set it in your .env file.",
            {"type": "noop"},
        )
        return

    stages_seen: list[str] = []

    try:
        async for event in create_monday_board(plan, workspace_id):
            stage = event.get("stage", "Working\u2026")
            stages_seen.append(stage)

            if event.get("done"):
                board_id  = event.get("board_id", "")
                board_url = event.get("board_url", "")

                state.setdefault("board", {})["id"]  = board_id
                state.setdefault("board", {})["url"] = board_url

                created_groups = event.get("created_groups") or []
                if created_groups and plan.get("groups"):
                    def _norm_name(s: str) -> str:
                        return " ".join(s.strip().lower().split())

                    api_id_by_name = {
                        _norm_name(cg["name"]): cg["id"]
                        for cg in created_groups if cg.get("id")
                    }
                    for g in plan["groups"]:
                        raw_title  = g.get("title") or g.get("name") or ""
                        matched_id = api_id_by_name.get(_norm_name(raw_title))
                        if matched_id:
                            g["id"] = matched_id
                        elif not g.get("id"):
                            print(f"[handle_building] WARNING: no id for group {raw_title!r}")
                    state["plan"] = plan

                state.setdefault("session", {})["current_step"] = "explanation"
                board_name    = plan.get("board_name", "your board")
                agent_message = _build_final_message(board_name, automations)

                yield (
                    state,
                    agent_message,
                    {
                        "type": "show_board_result",
                        "payload": {
                            "board_id":    board_id,
                            "board_url":   board_url,
                            "board_name":  board_name,
                            "stages":      stages_seen,
                            "automations": automations,
                        },
                    },
                )
            else:
                yield (
                    state,
                    stage,
                    {
                        "type": "loading_step",
                        "payload": {
                            "stage":         stage,
                            "stages_so_far": list(stages_seen),
                        },
                    },
                )

    except Exception as exc:
        print(f"[handle_building] error: {exc}")
        state.setdefault("session", {})["current_step"] = "explanation"
        yield (state, f"Something went wrong while building your board: {exc}", {"type": "noop"})


# ── Step handler: explanation ──────────────────────────────────────


async def handle_explanation(
    state: dict[str, Any],
) -> tuple[dict[str, Any], str, dict]:
    from tools.explain import generate_explanation

    board     = state.get("board") or {}
    board_url = board.get("url", "")

    try:
        explanation_text = await generate_explanation(board, state)
    except Exception as exc:
        print(f"[handle_explanation] error: {exc}")
        explanation_text = (
            "Your board is live and ready! "
            "Head over to monday.com to start using it with your team."
        )

    state.setdefault("explanation", {})["text"] = explanation_text
    state.setdefault("session", {})["current_step"] = "refinement"

    full_message = (
        explanation_text
        + "\n\n"
        + "Take a moment to look it over — I'm right here if you'd like to tweak anything. \U0001f60a"
    )

    return state, full_message, {
        "type": "show_board_link",
        "payload": {
            "board_url":  board_url,
            "board_name": (state.get("plan") or {}).get("board_name", "Your Board"),
        },
    }


# ── Step handler: refinement loop  ───────────────────────


def _append_history(state: dict[str, Any], user_request: str, changes: list[str]) -> None:
    ref = state.setdefault("refinement", {})
    ref["round"] = (ref.get("round") or 0) + 1
    ref.setdefault("history", []).append({
        "round":           ref["round"],
        "user_request":    user_request,
        "changes_applied": changes,
    })


def _norm(s: str) -> str:
    return " ".join(s.strip().lower().split())


async def handle_refinement(
    state: dict[str, Any],
    user_message: str,
) -> tuple[dict[str, Any], str, dict]:
    from tools.classify_refinement import classify_refinement
    from tools.monday_refinement import add_column, rename_group, delete_column

    board    = state.get("board") or {}
    board_id = board.get("id", "")
    plan     = state.get("plan") or {}

    # "Done" shortcut
    if user_message.strip().lower() in (
        "done", "done \u2014 show me next steps", "done\u2014show me next steps"
    ):
        _append_history(state, user_message, ["User finished refinement"])
        return await handle_cta(state)

    # Paywall
    ref         = state.get("refinement") or {}
    rounds_used = ref.get("round") or 0
    is_unlocked = bool((state.get("session") or {}).get("is_unlocked", False))


    if rounds_used >= 2 and not is_unlocked:
        return state, (
            "\U0001f512 You've used your 2 free AI edits. "
            "Enter the coupon code or start a monday.com trial to keep refining — "
            "or click **Done** to see your board summary."
        ), {"type": "show_cta", "payload": _cta_payload(state)}

    # Classify intent
    try:
        result = await classify_refinement(user_message, state)
        intent = result.get("intent", "UNKNOWN")
        params = result.get("params", {})
    except Exception as exc:
        print(f"[handle_refinement] classify error: {exc}")
        intent = "UNKNOWN"
        params = {}


    # ADD_COLUMN ──────────────────────────────────────────────────────────────
    if intent == "ADD_COLUMN":
        raw_name  = params.get("column_name") or user_message
        col_name  = _extract_entity_name(raw_name)
        col_type  = params.get("column_type", "text")

        columns = plan.get("columns") or []
        new_col = {
            "id":    col_name.lower().replace(" ", "_"),
            "name":  col_name,
            "type":  col_type,
            "title": col_name,
        }
        columns.append(new_col)
        plan["columns"] = columns
        state["plan"]   = plan

        if board_id:
            try:
                result_col    = await add_column(board_id, col_name, col_type)
                new_col["id"] = result_col.get("id", new_col["id"])
            except Exception as exc:
                print(f"[handle_refinement] add_column error: {exc}")

        agent_message = (
            f"\u2705 Done! I've added the **{col_name}** column ({col_type}) to your board. "
            f"Is there anything else you'd like to adjust? \U0001f60a"
        )
        _append_history(state, user_message, [f"Added column '{col_name}' ({col_type})"])
        return state, agent_message, {"type": "refinement_done"}

    # RENAME_GROUP ────────────────────────────────────────────────────────────
    if intent == "RENAME_GROUP":
        group_name = _extract_entity_name(params.get("group_name", ""))
        new_name   = _extract_entity_name(params.get("new_name",   ""))

        if not group_name or not new_name:
            return state, (
                "I didn't quite catch which group to rename and what to call it. "
                "Could you try again? e.g. \"Rename 'In Progress' to 'Active'\""
            ), {"type": "noop"}

        groups        = plan.get("groups") or []
        needle        = _norm(group_name)
        group_id      = None
        matched_group: dict | None = None

        for g in groups:                    # Pass 1: exact
            title = _norm(g.get("title") or g.get("name") or "")
            if title == needle:
                group_id = g.get("id") or g.get("group_id"); matched_group = g; break

        if group_id is None:                # Pass 2: partial
            for g in groups:
                title = _norm(g.get("title") or g.get("name") or "")
                if needle in title or title in needle:
                    group_id = g.get("id") or g.get("group_id"); matched_group = g; break

        if group_id is None:                # Pass 3: group_id string
            for g in groups:
                gid = (g.get("id") or g.get("group_id") or "").lower().strip()
                if gid and (needle in gid or gid in needle):
                    group_id = gid; matched_group = g; break

        if board_id and matched_group is not None and not group_id:   # Recovery
            try:
                from tools.monday import fetch_board_groups
                live_groups   = await fetch_board_groups(board_id)
                matched_title = _norm(matched_group.get("title") or matched_group.get("name") or "")
                for lg in live_groups:
                    if _norm(lg.get("name") or "") == matched_title:
                        group_id            = lg["id"]
                        matched_group["id"] = group_id
                        state["plan"]       = plan
                        break
            except Exception as exc:
                print(f"[rename_group] live group fetch failed: {exc}")

        if board_id and group_id:
            try:
                await rename_group(board_id, group_id, new_name)
                if matched_group is not None:
                    matched_group["title"] = new_name
                    matched_group["name"]  = new_name
                state["plan"] = plan
                agent_message = (
                    f'\u2705 Done! I\'ve renamed **"{group_name}"** to **"{new_name}"**. '
                    f"Refresh monday.com to see the change. Is there anything else you'd like to adjust? \U0001f60a"
                )
            except Exception as exc:
                print(f"[handle_refinement] rename_group error: {exc}")
                agent_message = (
                    f"\u26a0\ufe0f I couldn't rename the group via the API ({exc}). "
                    "You can rename it manually in monday.com — just double-click the group name."
                )
        else:
            available_display = [
                g.get("title") or g.get("name") or "" for g in groups
                if (g.get("title") or g.get("name"))
            ]
            available_str = (
                ", ".join(f'"{t}"' for t in available_display)
                if available_display else "none found"
            )
            agent_message = (
                f'\u26a0\ufe0f I couldn\'t find a group called **"{group_name}"**. '
                f"The current groups are: {available_str}."
            )

        _append_history(state, user_message, [f"Renamed group '{group_name}' -> '{new_name}'"])
        return state, agent_message, {"type": "refinement_done"}

    # ADD_AUTOMATION ──────────────────────────────────────────────────────────
    if intent == "ADD_AUTOMATION":
        description = params.get("description", user_message)

        plan.setdefault("automations", []).append({
            "name":    description[:60],
            "trigger": description,
            "action":  "Configure in monday.com Automations panel",
        })
        state["plan"] = plan

        agent_message = (
            f'\u2705 I\'ve noted that automation: **"{description}"**. '
            "Since monday.com's API doesn't support adding automations directly, you'll set it up "
            "inside your board — go to **Automations \u2192 + Add Automation** and it takes about 30 seconds. "
            "I'll include it in your guide below. Is there anything else you'd like to add? \U0001f60a"
        )
        _append_history(state, user_message, [f"Added automation note: '{description}'"])
        return state, agent_message, {"type": "refinement_done"}

    # SIMPLIFY ────────────────────────────────────────────────────────────────
    if intent == "SIMPLIFY":
        columns         = plan.get("columns") or []
        ESSENTIAL_COUNT = 4
        optional_cols   = columns[ESSENTIAL_COUNT:]
        removed_names: list[str] = []

        if not optional_cols:
            _append_history(state, user_message, ["SIMPLIFY: no optional columns found"])
            return state, (
                "Your board is already pretty lean — it only has the essential columns. "
                "Nothing to remove! Does that feel right to you? \U0001f60a"
            ), {"type": "refinement_done"}

        if board_id:
            for col in optional_cols:
                col_id   = col.get("id") or col.get("column_id")
                col_name = col.get("title") or col.get("name") or col_id
                if col_id:
                    try:
                        await delete_column(board_id, col_id)
                        removed_names.append(col_name)
                    except Exception as exc:
                        print(f"[handle_refinement] delete_column error for {col_id}: {exc}")
        else:
            removed_names = [col.get("title") or col.get("name") or "?" for col in optional_cols]

        plan["columns"] = columns[:ESSENTIAL_COUNT]
        state["plan"]   = plan

        if removed_names:
            names_str     = ", ".join(f'"{n}"' for n in removed_names)
            agent_message = (
                f"\u2705 Simplified! I've removed {len(removed_names)} optional column(s): {names_str}. "
                f"Your board now has just the essentials. "
                f"Are you comfortable with this structure? \U0001f60a"
            )
            _append_history(state, user_message, [f"Removed columns: {names_str}"])
        else:
            agent_message = "Simplification done — the board is already lean!"
            _append_history(state, user_message, ["SIMPLIFY: no columns removed"])

        return state, agent_message, {"type": "refinement_done"}

    # MAJOR_CHANGE ────────────────────────────────────────────────────────────
    if intent == "MAJOR_CHANGE":
        from tools.plan import generate_plan

        try:
            new_plan = await generate_plan(state, feedback=user_message.strip())
            state.setdefault("plan", {}).update(new_plan)
            state["plan"]["approved"] = False
        except Exception as exc:
            print(f"[handle_refinement] MAJOR_CHANGE plan error: {exc}")
            state.setdefault("session", {})["current_step"] = "refinement"
            _append_history(state, user_message, ["MAJOR_CHANGE: plan regeneration failed"])
            return state, (
                "\u26a0\ufe0f I couldn't regenerate the plan right now — please try again in a moment."
            ), {"type": "noop"}

        state.setdefault("session", {})["current_step"] = "plan"
        _append_history(state, user_message, ["MAJOR_CHANGE: triggered full plan regeneration"])
        return state, (
            "That's a meaningful change — I've put together a brand-new plan for you. "
            "Have a look and let me know how this feels. We can always adjust further! \U0001f60a"
        ), _plan_ui_action(state)

    # Fallback
    return state, (
        "I'm not quite sure how to handle that. "
        "You can ask me to add a column, rename a stage, simplify the board, or add an automation. "
        "What would you like to do? \U0001f60a"
    ), {"type": "noop"}


# ── Dynamic pricing logic ──────────────────────────────────────────


def _resolve_team_size_number(state: dict[str, Any]) -> int | None:
    disc       = state.get("discovery") or {}
    enrichment = (state.get("company") or {}).get("enrichment") or {}


    disc_size = disc.get("team_size")
    if disc_size in (None, "unknown", ""):
        disc_size = None

    raw = disc_size or enrichment.get("size_hint") or ""
    if not raw:
        return None

    raw = str(raw).strip().lower()

    bucket_map = {
        "1\u20135":    3,   "1-5":    3,
        "6\u201320":   13,  "6-20":   13,
        "21\u2013100": 60,  "21-100": 60,
        "100+":        150,
        "small":       8,
        "medium":      30,
        "mid-size":    30,
        "mid-market":  60,
        "large":       150,
        "enterprise":  150,
    }

    # Pass 1: exact match — handles clean values like "enterprise", "100+", "1-5"
    if raw in bucket_map:
        return bucket_map[raw]

    # Pass 2: substring match — handles values like "21-100 people" or "large team"
    for key, val in bucket_map.items():
        if key in raw:
            return val

    m = re.search(r"\d+", raw)
    return int(m.group()) if m else None

def _get_pricing_recommendation(state: dict[str, Any]) -> dict[str, str]:
    size = _resolve_team_size_number(state)
    disc = state.get("discovery") or {}
    enrichment = (state.get("company") or {}).get("enrichment") or {}

    raw_size = (
        disc.get("team_size") or
        enrichment.get("size_hint") or
        "your team"
    )
    use_case   = disc.get("use_case",   "your workflows")
    pain_point = disc.get("pain_point", "visibility")

    _enterprise_keywords = {"enterprise", "large", "100+", "mid-market"}
    raw_normalised = str(raw_size).strip().lower()
    force_enterprise = any(kw in raw_normalised for kw in _enterprise_keywords)

    # Humanise keyword-only size labels so the rationale copy reads naturally.
    # e.g. raw_size="enterprise" → display_size="an enterprise-level team"
    _display_map = {
        "enterprise":  "an enterprise-level team",
        "large":       "a large-scale team",
        "100+":        "a team of 100+",
        "mid-market":  "a mid-market team",
        "medium":      "a mid-sized team",
        "mid-size":    "a mid-sized team",
        "small":       "a small team",
    }
    display_size = _display_map.get(raw_normalised, f"a team of {raw_size}")

    if force_enterprise or (size is not None and size > 50):
        return {
            "plan_name":   "Enterprise",
            "price_label": "Custom pricing",
            "pricing_url": "https://monday.com/pricing",
            "rationale": (
                f"With {display_size}, the **Enterprise plan** is the right call \u2014 "
                f"you'll need advanced permissions, SSO, and dedicated support to scale {use_case} securely."
            ),
        }
    elif size is not None and size > 10:
        return {
            "plan_name":   "Pro",
            "price_label": "$20 / seat / month",
            "pricing_url": "https://monday.com/pricing",
            "rationale": (
                f"With {display_size}, the **Pro plan** is the best fit \u2014 "
                f"it unlocks the automation volume and timeline views you'll need to tackle {pain_point}."
            ),
        }
    else:
        return {
            "plan_name":   "Standard",
            "price_label": "$12 / seat / month",
            "pricing_url": "https://monday.com/pricing",
            "rationale": (
                f"With {display_size}, the **Standard plan** gives you everything "
                f"you need to manage {use_case} without paying for features you won't use yet."
            ),
        }


# ── Step handler: CTA  ───────────────────────────────────


def _cta_payload(state: dict[str, Any]) -> dict[str, Any]:
    plan       = state.get("plan")       or {}
    board      = state.get("board")      or {}
    disc       = state.get("discovery")  or {}
    company    = state.get("company")    or {}
    enrichment = company.get("enrichment") or {}
    session    = state.get("session")    or {}
    ref        = state.get("refinement") or {}

    pricing = _get_pricing_recommendation(state)

    return {
        "board_name":       plan.get("board_name")      or "Your Board",
        "column_count":     len(plan.get("columns")     or []),
        "automation_count": len(plan.get("automations") or []),
        "board_url":        board.get("url")             or "",
        "is_unlocked":      bool(session.get("is_unlocked", False)),
        "pricing": pricing,
        "discovery": {
            "company_name":  company.get("name")             or "",
            "industry":      enrichment.get("industry")      or "",
            "business_type": enrichment.get("business_type") or "",
            "team_size":     disc.get("team_size") or enrichment.get("size_hint") or "",
            "team_type":     disc.get("team_type")  or "",
            "use_case":      disc.get("use_case")   or "",
            "pain_point":    disc.get("pain_point") or "",
        },
        "solution": {
            "board_name":  plan.get("board_name")  or "",
            "template":    plan.get("template")    or "",
            "rationale":   plan.get("rationale")   or "",
            "columns":     [c.get("name") or c.get("title") for c in (plan.get("columns")      or [])],
            "groups":      [g.get("name") or g.get("title") for g in (plan.get("groups")       or [])],
            "automations": [a.get("name") or a.get("trigger") for a in (plan.get("automations") or [])],
            "board_url":   board.get("url") or "",
        },
        "refinement_history": ref.get("history") or [],
    }


def _reset_session_for_new_board(state: dict[str, Any]) -> dict[str, Any]:
    """
    Full state wipe for starting a brand-new board.

    Clears all company/discovery/plan/board/refinement data AND the
    dynamic_options chip cache so the next discovery run generates
    fresh, industry-specific chips for the new company.

    Called from handle_cta when the user sends "build another board"
    (or any semantically equivalent reset phrase) server-side.
    The frontend's buildResetState() mirrors this logic and also
    sets dynamic_options: {} so both paths stay in sync.
    """
    session = state.get("session") or {}
    return {
        **state,
        "session": {
            **session,
            "current_step":    "company",
            "dynamic_options": {},   # ← purge LLM chip cache
        },
        "company":     {
            "name": None, "description": None,
            "enrichment": {
                "industry": None, "business_type": None,
                "size_hint": None, "confidence": None, "confirmed": False,
            },
        },
        "discovery":   {"team_type": None, "use_case": None, "pain_point": None, "team_size": None},
        "plan":        {"approved": False, "board_name": None, "template": None, "rationale": None,
                        "columns": [], "groups": [], "sample_items": [], "automations": []},
        "board":       {"id": None, "url": None, "version": 0},
        "explanation": {"text": None},
        "refinement":  {"round": 0, "history": []},
    }


async def handle_cta(
    state: dict[str, Any],
    user_message: str = "",
) -> tuple[dict[str, Any], str, dict]:
    is_unlocked = bool((state.get("session") or {}).get("is_unlocked", False))

    # Server-side "build another board" reset trigger
    _reset_phrases = {"build another board", "start over", "restart", "new board"}
    if user_message.strip().lower() in _reset_phrases:
        state = _reset_session_for_new_board(state)
        return state, (
            "Let's do it again! 🚀 What's the name of the next company we're building for?"
        ), {"type": "noop"}

    if is_unlocked and user_message.strip():
        state.setdefault("session", {})["current_step"] = "refinement"
        return await handle_refinement(state, user_message)

    state.setdefault("session", {})["current_step"] = "cta"

    payload          = _cta_payload(state)
    board_name       = payload["board_name"]
    column_count     = payload["column_count"]
    automation_count = payload["automation_count"]
    pricing          = payload["pricing"]

    agent_message = (
        f"\U0001f389 We did it! **{board_name}** is live with "
        f"{column_count} column{'s' if column_count != 1 else ''}"
        + (
            f" and {automation_count} automation{'s' if automation_count != 1 else ''} ready to configure"
            if automation_count else ""
        )
        + f". {pricing['rationale']} It's been a pleasure working with you on this — I hope your team loves it! \U0001f64f"
    )

    return state, agent_message, {"type": "show_cta", "payload": payload}
