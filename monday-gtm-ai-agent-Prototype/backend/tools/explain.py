"""
tools/explain.py — board explanation generator.

Calls Claude to produce a warm, 3-paragraph explanation of the board
that was just created, tailored to the team's pain point and industry.
"""

from __future__ import annotations

import os
from typing import Any

import anthropic


async def generate_explanation(board: dict[str, Any], state: dict[str, Any]) -> str:
    """
    Generate a 3-paragraph explanation of the newly created board.

    Parameters
    ----------
    board : dict
        state["board"] — contains id, url, version.
    state : dict
        Full agent state — used to pull plan, discovery, and company context.

    Returns
    -------
    str
        The explanation text (≤ 150 words).
    """
    plan       = state.get("plan") or {}
    discovery  = state.get("discovery") or {}
    company    = state.get("company") or {}
    enrichment = company.get("enrichment") or {}

    board_name  = plan.get("board_name", "Your Board")
    team_type   = discovery.get("team_type") or "your team"
    pain_point  = discovery.get("pain_point") or "unclear priorities"
    industry    = enrichment.get("industry") or "your industry"
    columns     = plan.get("columns") or []
    automations = plan.get("automations") or []

    # Build a readable column list for the prompt
    column_names = ", ".join(
        c.get("title") or c.get("name") or str(c)
        for c in columns
    ) or "the configured columns"

    # Build a readable automation list
    auto_names = ", ".join(
        a.get("name") or str(a) for a in automations
    ) or "no automations"

    prompt = f"""The board '{board_name}' was just built for a {team_type} team.
Columns: {column_names}
Pain point: {pain_point}
Industry: {industry}
Automations planned: {auto_names}

Write a warm, 3-paragraph explanation:
Para 1: What the board does and how it directly solves the stated pain.
Para 2: Why the single most non-obvious column was included — the insight behind it.
Para 3: How the automations connect to real daily work (if none, describe how the board structure itself reduces manual overhead).

Tone: direct and smart — like a senior monday.com consultant, not salesy.
Max 150 words total. Plain text only, no markdown, no bullet points."""

    client = anthropic.AsyncAnthropic(api_key=os.environ["ANTHROPIC_API_KEY"])

    message = await client.messages.create(
        model="claude-opus-4-5",
        max_tokens=400,
        messages=[{"role": "user", "content": prompt}],
    )

    return message.content[0].text.strip()
