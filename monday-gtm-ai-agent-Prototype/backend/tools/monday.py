"""
tools/monday.py — monday.com GraphQL API integration for 

Executes board creation mutations in sequence:
1. Create board
2. Create columns
3. Create groups
4. Create sample items in the first group

Yields progress events for streaming UI feedback.
"""

from __future__ import annotations

import asyncio
import os
from typing import Any, AsyncGenerator

import httpx

# ── Config ────────────────────────────────────────────────────────────────────

MONDAY_API_URL = "https://api.monday.com/v2"
MONDAY_API_KEY = os.getenv("MONDAY_API_KEY", "")
MONDAY_ACCOUNT_SLUG = os.getenv("MONDAY_ACCOUNT_SLUG", "myaccount")  # e.g. "acme" → acme.monday.com

MUTATION_DELAY = 0.3  # seconds between mutations to avoid rate limits

# ── Column type mapping ───────────────────────────────────────────────────────

# Maps LLM-returned / legacy column type labels → monday.com ColumnType enum
# values for API version 2023-10.
#
# IMPORTANT: "color" was renamed to "status" in API 2023-10. Every path that
# builds a create_column mutation must go through this map so the old name
# never reaches the API.  This is the single source of truth — keep it in sync
# with tools/monday_refinement.py's COLUMN_TYPE_MAP.
COLUMN_TYPE_MAP: dict[str, str] = {
    # Current canonical names
    "status":          "status",   # was "color" before 2023-10
    "date":            "date",
    "people":          "people",
    "person":          "people",   # alias
    "owner":           "people",   # alias
    "text":            "text",
    "numbers":         "numbers",
    "number":          "numbers",  # alias
    "budget":          "numbers",  # alias
    "link":            "link",
    "url":             "link",     # alias
    "timeline":        "timeline",
    "checkbox":        "checkbox",
    "dropdown":        "dropdown",
    "email":           "email",
    "phone":           "phone",
    "rating":          "rating",
    "long_text":       "long_text",
    "file":            "file",
    "formula":         "formula",
    "hour":            "hour",
    "week":            "week",
    "world_clock":     "world_clock",
    "country":         "country",
    "color_picker":    "color_picker",
    # Legacy aliases — map stale names to current 2023-10 enum values
    "color":           "status",         # THE root cause of the 'color' enum error
    "priority":        "status",         # LLM often emits "priority" → status column
    "multiple-person": "people",
    "numeric":         "numbers",
    "timerange":       "timeline",
    "boolean":         "checkbox",
    "long-text":       "long_text",
    "deadline":        "date",
}

# ── Fallback template definitions ─────────────────────────────────────────────

TEMPLATES: dict[str, dict[str, Any]] = {
    "sales_pipeline": {
        "columns": [
            {"name": "Status", "type": "status"},
            {"name": "Owner", "type": "people"},
            {"name": "Close Date", "type": "date"},
            {"name": "Deal Value", "type": "numbers"},
            {"name": "Company", "type": "text"},
            {"name": "Next Step", "type": "text"},
        ],
        "groups": [
            {"name": "Prospecting", "position": 1},
            {"name": "Qualified", "position": 2},
            {"name": "Proposal Sent", "position": 3},
            {"name": "Negotiation", "position": 4},
            {"name": "Closed Won", "position": 5},
            {"name": "Closed Lost", "position": 6},
        ],
        "sample_items": ["Acme Corp deal", "New enterprise lead", "Follow-up call"],
    },
    "project_mgmt": {
        "columns": [
            {"name": "Status", "type": "status"},
            {"name": "Owner", "type": "people"},
            {"name": "Due Date", "type": "date"},
            {"name": "Priority", "type": "status"},
            {"name": "Timeline", "type": "timeline"},
            {"name": "Notes", "type": "text"},
        ],
        "groups": [
            {"name": "Backlog", "position": 1},
            {"name": "In Progress", "position": 2},
            {"name": "Review", "position": 3},
            {"name": "Done", "position": 4},
        ],
        "sample_items": ["Project kickoff", "Design mockups", "Stakeholder review"],
    },
    "task_mgmt": {
        "columns": [
            {"name": "Status", "type": "status"},
            {"name": "Assigned To", "type": "people"},
            {"name": "Due Date", "type": "date"},
            {"name": "Priority", "type": "status"},
            {"name": "Notes", "type": "text"},
        ],
        "groups": [
            {"name": "To Do", "position": 1},
            {"name": "In Progress", "position": 2},
            {"name": "Done", "position": 3},
        ],
        "sample_items": ["Task one", "Task two", "Task three"],
    },
    "operations": {
        "columns": [
            {"name": "Status", "type": "status"},
            {"name": "Owner", "type": "people"},
            {"name": "Due Date", "type": "date"},
            {"name": "Department", "type": "dropdown"},
            {"name": "Budget", "type": "numbers"},
            {"name": "Notes", "type": "text"},
        ],
        "groups": [
            {"name": "Planning", "position": 1},
            {"name": "Active", "position": 2},
            {"name": "On Hold", "position": 3},
            {"name": "Complete", "position": 4},
        ],
        "sample_items": ["Quarterly review", "Vendor onboarding", "Policy update"],
    },
}


# ── GraphQL helpers ───────────────────────────────────────────────────────────


async def _gql(client: httpx.AsyncClient, query: str) -> dict[str, Any]:
    """Execute a single GraphQL mutation/query against the monday.com API."""
    # Read token at call time (not module-import time) so dotenv has loaded.
    # Prefer MONDAY_API_KEY; fall back to MONDAY_API_TOKEN for compatibility.
    token = os.environ.get("MONDAY_API_KEY") or os.environ.get("MONDAY_API_TOKEN", "")
    if not token:
        raise RuntimeError(
            "Monday.com API token is not set. "
            "Add MONDAY_API_KEY=<your_token> to your .env file."
        )

    resp = await client.post(
        MONDAY_API_URL,
        json={"query": query},
        headers={
            "Authorization": f"Bearer {token}",  # bare token → 401
            "Content-Type": "application/json",
            "API-Version": "2023-10",
        },
        timeout=30.0,
    )
    if not resp.is_success:
        raise RuntimeError(
            f"monday.com API HTTP {resp.status_code}:\n{resp.text}"
        )
    data = resp.json()

    if "errors" in data:
        raise RuntimeError(f"monday.com GraphQL error: {data['errors']}")

    return data


# ── Board creation pipeline ───────────────────────────────────────────────────


async def create_monday_board(
    plan: dict[str, Any],
    workspace_id: str,
) -> AsyncGenerator[dict[str, Any], None]:
    """
    Async generator that yields progress events while creating the board.

    Yields dicts: { "stage": str, "done": bool, "board_id"?: str, "board_url"?: str }

    Usage:
        async for event in create_monday_board(plan, workspace_id):
            print(event)
    """

    board_name = plan.get("board_name") or "New Board"
    template_key = plan.get("template") or "task_mgmt"

    # Resolve columns — fall back to template if LLM gave us none
    raw_columns: list[dict] = plan.get("columns") or []
    if not raw_columns:
        raw_columns = TEMPLATES.get(template_key, TEMPLATES["task_mgmt"])["columns"]

    # Resolve groups — fall back to template
    raw_groups: list[dict] = plan.get("groups") or []
    if not raw_groups:
        raw_groups = TEMPLATES.get(template_key, TEMPLATES["task_mgmt"])["groups"]

    # Resolve sample items — fall back to template
    sample_items: list[str] = plan.get("sample_items") or []
    if not sample_items:
        sample_items = TEMPLATES.get(template_key, TEMPLATES["task_mgmt"]).get("sample_items", [])

    async with httpx.AsyncClient() as client:

        # ── Stage 1: Create board ──────────────────────────────────────────────
        yield {"stage": "Creating your board…", "done": False}

        create_board_mutation = f"""
        mutation {{
          create_board(
            board_name: {_gql_string(board_name)},
            board_kind: public,
            workspace_id: {int(workspace_id)}
          ) {{
            id
          }}
        }}
        """
        result = await _gql(client, create_board_mutation)
        board_id = result["data"]["create_board"]["id"]
        await asyncio.sleep(MUTATION_DELAY)

        # ── Stage 2: Create columns ────────────────────────────────────────────
        yield {"stage": "Adding columns…", "done": False}

        for col in raw_columns:
            col_type = _resolve_column_type(col.get("type", "text"))
            col_title = col.get("name") or "Column"

            mutation = f"""
            mutation {{
              create_column(
                board_id: {board_id},
                title: {_gql_string(col_title)},
                column_type: {col_type}
              ) {{
                id
              }}
            }}
            """
            try:
                await _gql(client, mutation)
            except Exception as exc:
                # Non-fatal: skip bad column types gracefully
                print(f"[monday] skipping column '{col_title}': {exc}")
            await asyncio.sleep(MUTATION_DELAY)

        # ── Stage 3: Create groups ─────────────────────────────────────────────
        yield {"stage": "Setting up board groups…", "done": False}

        # monday.com creates a default group; we rename/add on top.
        # Sort by position, then create each group and capture its real id.
        sorted_groups = sorted(raw_groups, key=lambda g: g.get("position", 99))

        # created_groups: list of {"id": "<monday_gid>", "name": "<label>"}
        # These ids are propagated into state.plan.groups so the refinement
        # step can use them for rename / delete without a live API call.
        created_groups: list[dict[str, str]] = []

        for group in sorted_groups:
            group_name = group.get("name") or "Group"
            mutation = f"""
            mutation {{
              create_group(
                board_id: {board_id},
                group_name: {_gql_string(group_name)}
              ) {{
                id
              }}
            }}
            """
            try:
                result = await _gql(client, mutation)
                gid = result["data"]["create_group"]["id"]
                created_groups.append({"id": gid, "name": group_name})
                print(f"[monday] created group {group_name!r} → id={gid!r}")
            except Exception as exc:
                print(f"[monday] skipping group '{group_name}': {exc}")
                # Still record the group without an id so state.plan.groups
                # stays in sync with the plan even on partial failure.
                created_groups.append({"id": None, "name": group_name})
            await asyncio.sleep(MUTATION_DELAY)

        # ── Stage 4: Create sample items ───────────────────────────────────────
        yield {"stage": "Adding sample data…", "done": False}

        first_group_id = created_groups[0]["id"] if created_groups else None

        if first_group_id and sample_items:
            for item_name in sample_items[:5]:  # Cap at 5 to be safe
                mutation = f"""
                mutation {{
                  create_item(
                    board_id: {board_id},
                    group_id: {_gql_string(first_group_id)},
                    item_name: {_gql_string(item_name)}
                  ) {{
                    id
                  }}
                }}
                """
                try:
                    await _gql(client, mutation)
                except Exception as exc:
                    print(f"[monday] skipping item '{item_name}': {exc}")
                await asyncio.sleep(MUTATION_DELAY)

        # ── Done ───────────────────────────────────────────────────────────────
        board_url = f"https://{MONDAY_ACCOUNT_SLUG}.monday.com/boards/{board_id}"
        yield {
            "stage":   "Done!",
            "done":    True,
            "board_id":      board_id,
            "board_url":     board_url,
            # Carry created_groups back so orchestrator can persist real ids
            # into state.plan.groups — critical for later rename operations.
            "created_groups": created_groups,
        }


# ── Utilities ─────────────────────────────────────────────────────────────────


def _gql_string(value: str) -> str:
    """Escape a string value for inline use in a GraphQL mutation."""
    escaped = value.replace("\\", "\\\\").replace('"', '\\"')
    return f'"{escaped}"'


def _resolve_column_type(raw_type: str) -> str:
    """Map an LLM column type label to a monday.com column_type enum value."""
    normalised = raw_type.strip().lower()
    return COLUMN_TYPE_MAP.get(normalised, "text")


async def fetch_board_groups(board_id: str) -> list[dict[str, str]]:
    """
    Fetch all groups for a board from monday.com and return them as
    [{"id": "<gid>", "name": "<title>"}, ...].

    Used as a recovery path in the refinement rename flow when
    state.plan.groups has no ids (e.g. boards built before this fix).
    """
    query = f"""
    query {{
      boards(ids: [{board_id}]) {{
        groups {{
          id
          title
        }}
      }}
    }}
    """
    async with httpx.AsyncClient() as client:
        result = await _gql(client, query)

    boards = result.get("data", {}).get("boards") or []
    if not boards:
        return []
    return [
        {"id": g["id"], "name": g["title"]}
        for g in (boards[0].get("groups") or [])
    ]
