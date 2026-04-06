"""
tools/monday_refinement.py — monday.com API helpers for live board edits.

KEY DESIGN DECISIONS (each one fixes a specific 400/401 class of error):

1. ENUM INTERPOLATION — column_type is a GraphQL Enum, not a String.
   Passing it as a variable ($column_type: ColumnType! + "status" in the dict)
   serialises to a quoted JSON string, which the server rejects with 400.
   The only correct approach is to interpolate the enum literal directly into
   the query string so it appears unquoted:
       column_type: status      <- correct (enum literal)
       column_type: "status"    <- wrong   (string, causes 400)

2. board_id TYPES — monday.com's API is inconsistent across mutations:
   - create_column / delete_column  -> board_id must be an Int  (int(board_id))
   - update_group                   -> board_id must be a String (str(board_id))
   Sending the wrong type causes a 400 on the stricter mutations.

3. COLUMN_TYPE_MAP — several enum names changed in API version 2023-10:
   color -> status, multiple-person -> people, numeric -> numbers,
   timerange -> timeline, boolean -> checkbox, long-text -> long_text.

4. AUTH HEADER — requires "Bearer <token>", not a bare token (bare -> 401).
   Reads MONDAY_API_KEY first, falls back to MONDAY_API_TOKEN.

5. ERROR SURFACING — resp.text is included in the RuntimeError so 400 bodies
   (which contain the actual GraphQL error message) are visible in logs.
"""

from __future__ import annotations

import os
import httpx
from typing import Any


MONDAY_API_URL = "https://api.monday.com/v2"

# ── Column type map ───────────────────────────────────────────────────────────
#
# Maps human-friendly / legacy names -> canonical ColumnType enum values
# for monday.com API version 2023-10.
#
# IMPORTANT: these values are interpolated directly into the query string as
# bare enum literals (not passed as variables), so they must be exactly the
# enum name the API expects — no quotes, no spaces.

COLUMN_TYPE_MAP: dict[str, str] = {
    # Current canonical names (2023-10)
    "text":            "text",
    "status":          "status",       # was "color" before 2023-10
    "date":            "date",
    "person":          "people",       # was "multiple-person" before 2023-10
    "people":          "people",
    "number":          "numbers",      # was "numeric" before 2023-10
    "numbers":         "numbers",
    "timeline":        "timeline",     # was "timerange" before 2023-10
    "checkbox":        "checkbox",     # was "boolean" before 2023-10
    "dropdown":        "dropdown",
    "email":           "email",
    "phone":           "phone",
    "url":             "link",
    "link":            "link",
    "rating":          "rating",
    "long_text":       "long_text",    # was "long-text" before 2023-10
    "file":            "file",
    "formula":         "formula",
    "hour":            "hour",
    "week":            "week",
    "world_clock":     "world_clock",
    "country":         "country",
    "color_picker":    "color_picker",
    # Legacy aliases — map old names to current enum values so nothing silently
    # falls back to "text" if an old value is passed in.
    "color":           "status",
    "multiple-person": "people",
    "numeric":         "numbers",
    "timerange":       "timeline",
    "boolean":         "checkbox",
    "long-text":       "long_text",
}


# ── Auth headers ──────────────────────────────────────────────────────────────

def _headers() -> dict[str, str]:
    # MONDAY_API_KEY is the canonical name used in this app's .env.
    # MONDAY_API_TOKEN is kept as a fallback for backwards compatibility.
    token = os.environ.get("MONDAY_API_KEY") or os.environ.get("MONDAY_API_TOKEN", "")
    if not token:
        raise RuntimeError(
            "Monday.com API token is not set. "
            "Add MONDAY_API_KEY=<your_token> to your .env file."
        )
    return {
        "Authorization": f"Bearer {token}",  # bare token -> 401
        "Content-Type":  "application/json",
        "API-Version":   "2023-10",
    }


# ── GraphQL executor ──────────────────────────────────────────────────────────

async def _gql(query: str, variables: dict[str, Any] | None = None) -> dict[str, Any]:
    """
    Execute a GraphQL mutation/query against the monday.com v2 API.

    Raises RuntimeError with the full response body on any HTTP or GraphQL error
    so 400 bodies (which contain the actual error message) appear in logs.
    """
    payload: dict[str, Any] = {"query": query}
    if variables:
        payload["variables"] = variables

    async with httpx.AsyncClient(timeout=20) as client:
        resp = await client.post(MONDAY_API_URL, json=payload, headers=_headers())

    if not resp.is_success:
        raise RuntimeError(
            f"monday.com API HTTP {resp.status_code}:\n{resp.text}"
        )

    body = resp.json()
    if "errors" in body:
        raise RuntimeError(f"monday.com GraphQL error: {body['errors']}")

    return body.get("data", {})


# ── add_column ────────────────────────────────────────────────────────────────

async def add_column(board_id: str, name: str, col_type: str) -> dict[str, Any]:
    """
    Create a new column on an existing board.

    col_type accepts both current names ("status", "people") and legacy names
    ("color", "multiple-person") — all are normalised via COLUMN_TYPE_MAP.

    Returns {"id": "<new_column_id>"}

    WHY enum interpolation instead of a variable:
        Variables are JSON-serialised, so passing "status" as a variable
        produces  column_type: "status"  (a quoted string) in the wire format.
        monday.com ColumnType is a GraphQL Enum; enums must be unquoted literals
        in the query document, so we interpolate the resolved value directly.
    """
    # Normalise through COLUMN_TYPE_MAP — covers "color"→"status" and all other
    # legacy aliases.  Fall back to "text" for any unknown value.
    api_type = COLUMN_TYPE_MAP.get(col_type.lower(), "text")

    # board_id must be Int (not String) for create_column in API 2023-10.
    # column_type is a bare enum literal interpolated into the query string —
    # NOT passed as a variable (variables are quoted strings → 400).
    mutation = f"""
    mutation($board_id: ID!, $title: String!) {{
      create_column(
        board_id: $board_id,
        title: $title,
        column_type: {api_type}
      ) {{
        id
        title
        type
      }}
    }}
    """

    # NOTE: single braces here — this is a normal dict, not an f-string escape.
    data = await _gql(mutation, {
        "board_id": int(board_id),
        "title":    name,
    })
    return data.get("create_column", {"id": None})


# ── rename_group ──────────────────────────────────────────────────────────────

async def rename_group(board_id: str, group_id: str, new_name: str) -> dict[str, Any]:
    """
    Rename an existing group on a board.

    update_group takes board_id as a String (ID scalar), unlike create_column
    which requires an Int.  Do not cast to int here.

    Returns {"id": "<group_id>"}
    """
    mutation = """
    mutation($board_id: ID!, $group_id: String!, $new_value: String!) {
      update_group(
        board_id: $board_id,
        group_id: $group_id,
        group_attribute: title,
        new_value: $new_value
      ) {
        id
      }
    }
    """
    data = await _gql(mutation, {
        "board_id":  str(board_id),  # String / ID scalar for update_group
        "group_id":  group_id,
        "new_value": new_name,
    })
    return data.get("update_group", {"id": group_id})


# ── delete_column ─────────────────────────────────────────────────────────────

async def delete_column(board_id: str, column_id: str) -> dict[str, Any]:
    """
    Delete a column from a board (used by SIMPLIFY).

    board_id is declared as ID! (the GraphQL ID scalar), which monday.com
    accepts as a plain string. Using Int! caused a 400 error.

    Returns {"id": "<column_id>"}
    """
    mutation = """
    mutation($board_id: ID!, $column_id: String!) {
      delete_column(board_id: $board_id, column_id: $column_id) {
        id
      }
    }
    """
    data = await _gql(mutation, {
        "board_id":  str(board_id),  # ID! scalar — string form avoids Int! 400 error
        "column_id": column_id,
    })
    return data.get("delete_column", {"id": column_id})
