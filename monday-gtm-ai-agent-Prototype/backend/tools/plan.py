"""
tools/plan.py — LLM-powered monday.com board plan generation using Claude.

Calls Claude with full discovery context and returns a structured board plan
with columns, groups, sample items, and automations.
"""

from __future__ import annotations

import json
import re
from typing import Any

import anthropic

_client = anthropic.AsyncAnthropic()

_PLAN_PROMPT = """\
You are an expert monday.com workspace consultant helping set up boards for real businesses.

Given the context below, generate a tailored monday.com board plan. Make all names feel
specific and natural for this exact company — avoid generic placeholders.

Company: {company_name} — {company_description}
Industry: {industry}
Team: {team_type}
Use case: {use_case}
Pain point: {pain_point}
Team size: {team_size}

Respond with ONLY valid JSON — no explanation, no markdown, no backticks:
{{
  "board_name": "<specific, descriptive board name for this team>",
  "rationale": "<exactly 2 sentences explaining why this structure fits their specific situation>",
  "template": "<one of: sales_pipeline | project_mgmt | task_mgmt | operations>",
  "columns": [
    {{"name": "<column name>", "type": "<text|status|date|person|number|dropdown|timeline|checkbox>", "reason": "<why this column matters for them>"}}
  ],
  "groups": [
    {{"name": "<group/stage name>", "position": <1-based integer>}}
  ],
  "sample_items": ["<realistic item 1>", "<realistic item 2>", "<realistic item 3>"],
  "automations": [
    {{"name": "<automation name>", "trigger": "<when X happens>", "action": "<then do Y>"}}
  ]
}}

Rules:
- Include 5–8 columns that are genuinely useful for this team
- Include 3–6 groups/stages that reflect their real workflow
- Sample items should look like real work items for this specific company/team
- Include 2–3 automations that solve their stated pain point
- board_name should be specific, e.g. "Acme Corp — Sales Pipeline" not "Sales Board"
- All names must feel industry-appropriate and professional
"""


async def generate_plan(state: dict[str, Any], feedback: str | None = None) -> dict:
    """
    Call Claude to generate a tailored monday.com board plan.

    Args:
        state: Full agent state with company and discovery data.
        feedback: Optional adjustment feedback from user (Phase 4 refinement).

    Returns a dict matching PlanState schema.
    Falls back to a minimal safe plan on any error.
    """
    company = state.get("company") or {}
    enrichment = company.get("enrichment") or {}
    discovery = state.get("discovery") or {}

    company_name = company.get("name") or "your company"
    company_description = company.get("description") or enrichment.get("industry") or "a business"
    industry = enrichment.get("industry") or "unknown"
    team_type = discovery.get("team_type") or "the team"
    use_case = discovery.get("use_case") or "general project management"
    pain_point = discovery.get("pain_point") or "staying organised"
    team_size = str(discovery.get("team_size") or enrichment.get("size_hint") or "unknown")

    base_prompt = _PLAN_PROMPT.format(
        company_name=company_name,
        company_description=company_description,
        industry=industry,
        team_type=team_type,
        use_case=use_case,
        pain_point=pain_point,
        team_size=team_size,
    )

    if feedback:
        base_prompt += f"\n\nThe user has reviewed the plan and asked for this adjustment:\n\"{feedback}\"\n\nPlease revise the plan accordingly, keeping the same JSON structure."

    try:
        message = await _client.messages.create(
            model="claude-sonnet-4-20250514",
            max_tokens=1500,
            messages=[{"role": "user", "content": base_prompt}],
        )

        raw = message.content[0].text.strip()
        raw = re.sub(r"```[a-z]*", "", raw).strip().rstrip("`").strip()
        result = json.loads(raw)

        return {
            "board_name": str(result.get("board_name", f"{company_name} Board")),
            "rationale": str(result.get("rationale", "This board is tailored to your team's needs.")),
            "template": str(result.get("template", "task_mgmt")),
            "columns": result.get("columns", []),
            "groups": result.get("groups", []),
            "sample_items": result.get("sample_items", []),
            "automations": result.get("automations", []),
            "approved": False,
        }

    except Exception as exc:  # noqa: BLE001
        print(f"[generate_plan] error: {exc}")
        return {
            "board_name": f"{company_name} — Board",
            "rationale": "A general-purpose board to get your team started. You can customise it after creation.",
            "template": "task_mgmt",
            "columns": [
                {"name": "Status", "type": "status", "reason": "Track progress at a glance"},
                {"name": "Owner", "type": "person", "reason": "Know who's responsible"},
                {"name": "Due Date", "type": "date", "reason": "Stay on top of deadlines"},
            ],
            "groups": [
                {"name": "To Do", "position": 1},
                {"name": "In Progress", "position": 2},
                {"name": "Done", "position": 3},
            ],
            "sample_items": ["Task one", "Task two", "Task three"],
            "automations": [
                {
                    "name": "Notify on due date",
                    "trigger": "When due date arrives",
                    "action": "Notify the item owner",
                }
            ],
            "approved": False,
        }
