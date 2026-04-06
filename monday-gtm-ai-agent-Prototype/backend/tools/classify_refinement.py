"""
tools/classify_refinement.py — intent classifier.

Takes a free-text refinement request and asks Claude to classify it into one of:
  ADD_COLUMN      { name, type }
  RENAME_GROUP    { group_name, new_name }
  ADD_AUTOMATION  { description }
  SIMPLIFY        {}
  MAJOR_CHANGE    {}

Returns a dict: { "intent": "ADD_COLUMN", "params": { "name": "Budget", "type": "number" } }
"""

from __future__ import annotations

import json
import os
from typing import Any

import anthropic


INTENTS = ("ADD_COLUMN", "RENAME_GROUP", "ADD_AUTOMATION", "SIMPLIFY", "MAJOR_CHANGE")

_SYSTEM = """\
You are a monday.com board assistant. A user is asking to refine their board.
Classify the request as exactly ONE of these intents:

ADD_COLUMN     — user wants a new column added (extract: name, type)
RENAME_GROUP   — user wants a group/stage renamed (extract: group_name, new_name)
ADD_AUTOMATION — user wants a new automation (extract: description)
SIMPLIFY       — user wants the board simplified / extra columns removed
MAJOR_CHANGE   — user wants a fundamental restructure (columns, groups, whole plan)

Respond ONLY with a JSON object — no markdown fences, no prose:
{
  "intent": "ADD_COLUMN",
  "params": { "name": "Budget", "type": "number" }
}

For SIMPLIFY and MAJOR_CHANGE, params can be {}.
For ADD_COLUMN, type should be one of: text, status, date, person, number, timeline,
checkbox, dropdown, email, phone, url, rating, long_text, file.
For RENAME_GROUP, group_name is the current name (or best guess from context),
new_name is what the user wants it called.
For ADD_AUTOMATION, description is a plain-English summary of the trigger and action.
"""


async def classify_refinement(
    user_message: str,
    state: dict[str, Any],
) -> dict[str, Any]:
    """
    Ask Claude to classify the user's refinement intent.

    Returns:
        { "intent": str, "params": dict }
    Raises:
        ValueError if classification fails after retry.
    """
    plan      = state.get("plan") or {}
    discovery = state.get("discovery") or {}

    # Provide board context so Claude can resolve references like "the status column"
    columns     = [c.get("title") or c.get("name") for c in (plan.get("columns") or [])]
    groups      = [g.get("title") or g.get("name") for g in (plan.get("groups") or [])]
    board_name  = plan.get("board_name", "the board")
    team_type   = discovery.get("team_type", "")

    context = (
        f"Board: {board_name} ({team_type} team)\n"
        f"Current columns: {', '.join(c for c in columns if c)}\n"
        f"Current groups: {', '.join(g for g in groups if g)}\n"
    )

    user_prompt = f"{context}\nUser request: {user_message}"

    client = anthropic.AsyncAnthropic(api_key=os.environ["ANTHROPIC_API_KEY"])

    message = await client.messages.create(
        model="claude-haiku-4-5-20251001",   # Fast + cheap for classification
        max_tokens=200,
        system=_SYSTEM,
        messages=[{"role": "user", "content": user_prompt}],
    )

    raw = message.content[0].text.strip()

    # Strip accidental markdown fences
    if raw.startswith("```"):
        raw = raw.split("```")[1]
        if raw.startswith("json"):
            raw = raw[4:]
    raw = raw.strip()

    try:
        result = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise ValueError(f"classify_refinement: invalid JSON from Claude: {raw!r}") from exc

    intent = result.get("intent", "").upper()
    if intent not in INTENTS:
        raise ValueError(f"classify_refinement: unknown intent {intent!r}")

    return {
        "intent": intent,
        "params": result.get("params") or {},
    }
