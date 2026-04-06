# GTM AI Agent  — Flow Overview & Technical Documentation

---

## 2. Flow Overview: The Customer Journey

### Step-by-Step Journey

The agent moves a prospect through **8  states**, managed in `state.py` and orchestrated via `main.py` and `orchestrator.py`. Each state transition is explicit — the `current_step` field in `SessionState` acts as the single source of truth for routing.

---

**Step 1 — Greeting & Company Input (`idle` → `company`)**

The session initialises with `initial_state()`, which creates a fully-typed blank state object. Noa greets the prospect and asks for their company name. No LLM is involved at this stage — it's a string capture.

---

**Step 2 — LLM Enrichment (`company` → `enrichment` → `magic_pending`)**

Once the company name is submitted, `main.py` transitions to the `enrichment` step and immediately calls `enrich_company()` in `tools/enrich.py`. This fires a Claude Sonnet prompt that infers the company's **industry, business type, size hint, and confidence score** — purely from the name itself, without any external database lookup.

- If `confidence >= 0.6`, the agent surfaces a **"Magic card"** — a structured UI action (`show_wow_card`) presenting the inferred profile for the user to confirm or correct.
- If confidence is low, the agent skips the card and jumps directly into discovery.
- Corrections are accepted as a JSON patch and merged into the enrichment state before proceeding.

---

**Step 3 — Dynamic Discovery (`discovery_q1` → `discovery_q5`)**

The agent runs five sequential discovery questions, defined in the `DISCOVERY_QUESTIONS` map in `orchestrator.py`. Questions cover: company description, team type, use case, pain point, and team size.

The key AI moment here is the **dynamic option generation**. For questions Q2–Q4, instead of showing a fixed chip list, the agent calls `_llm_discovery_options()` (Claude Haiku — fast and cheap) to generate **industry-specific quick-reply chips** on the fly. For example:

- A **SaaS company** sees: `["Customer onboarding", "Sprint planning", "Sales pipeline", "Other"]`
- A **Legal firm** sees: `["Matter management", "Contract lifecycle", "Billing & invoicing", "Other"]`

Results are cached in `session["dynamic_options"]` so the LLM is called only once per question per session. Static fallback tables (`_FALLBACK_USE_CASES`, `_FALLBACK_PAIN_POINTS`, `_FALLBACK_TEAM_TYPES`) are used silently if the LLM call fails.

---

**Step 4 — Board Planning (`plan` / `plan_adjustment`)**

With discovery complete, `handle_plan()` calls `generate_plan()` in `tools/plan.py`. This is the **strategic LLM call** — Claude Sonnet receives the full enrichment and discovery context and returns a structured JSON board plan including:

- A specific `board_name` 
- 5–8 tailored `columns` with types and reasoning per column
- 3–6 workflow `groups` ordered by pipeline stage
- Realistic `sample_items` reflecting the company's actual domain
- 2–3 `automations` mapped to the stated pain point

The user is shown this plan and can either **approve it** or submit adjustment feedback. If feedback is provided, the same prompt is re-run with the feedback appended, and the plan is regenerated (`plan_adjustment` step).

---

**Step 5 — Board Building (`building`)**

On approval, `main.py` routes to the `/agent/build` streaming endpoint. `handle_building()` calls `create_monday_board()` in `tools/monday.py`, which executes a sequential pipeline of GraphQL mutations against the monday.com API:

1. `create_board` — creates the board in the target workspace
2. `create_column` — adds each planned column (with column type normalised via `COLUMN_TYPE_MAP`)
3. `create_group` — adds each workflow stage
4. `create_item` — populates up to 5 sample items in the first group

Progress is streamed to the frontend as **NDJSON events** (`{"stage": "Adding columns…", "done": false}`), enabling a real-time build indicator in the UI.

---

**Step 6 — Explanation (`explanation`)**

Once the board is live, `handle_explanation()` calls `generate_explanation()` in `tools/explain.py`. Claude Opus receives the full board context (columns, automations, pain point, industry) and writes a **3-paragraph consultant-style explanation** of why the board was designed this way — what each key decision solves and how the automations connect to daily work.

---

**Step 7 — Refinement Loop (`refinement`)**

The user can request board changes in plain English. Each request is processed in two stages:

1. **Intent Classification** (`tools/classify_refinement.py`) — Claude Haiku classifies the request into one of five intents: `ADD_COLUMN`, `RENAME_GROUP`, `ADD_AUTOMATION`, `SIMPLIFY`, or `MAJOR_CHANGE`. The model is given the current board context (column names, group names, board name) to resolve references like "the status column" correctly.

2. **Action Execution** (`tools/monday_refinement.py`) — The appropriate monday.com API mutation is called: `create_column`, `update_group`, or `delete_column`. Column types are normalised through `COLUMN_TYPE_MAP` to ensure enum correctness (e.g. `"color"` → `"status"`, `"multiple-person"` → `"people"`).

A **refinement round counter** is tracked in `RefinementState`. When the free round limit is reached, the agent transitions to the CTA step.

---

**Step 8 — CTA & Pricing Recommendation (`cta`)**

`handle_cta()` calls `_get_pricing_recommendation()`, which maps the collected `team_size` to a monday.com plan:

| Team Size | Recommended Plan |
|---|---|
| ≤ 10 seats | Standard — $12/seat/month |
| 11–50 seats | Pro — $20/seat/month |
| 50+ seats | Enterprise — Custom pricing |

The recommendation is contextualised with the prospect's specific use case and pain point, making the upsell feel consultative rather than generic. A `show_cta` UI action is emitted with the full discovery and solution summary, which the frontend uses to render the final CTA screen.

---

### State Transition Summary

```
idle → company → enrichment → wow_pending → discovery_q1 → ... → discovery_q5
     → plan → plan_adjustment? → building → explanation → refinement → cta
```

---

### Assumptions & Mocked Logic

- **Payment links are not live Stripe integrations.** The CTA screen surfaces `monday.com/pricing` URLs with the appropriate plan pre-selected. A real implementation would generate a Stripe Checkout session server-side and pass a one-time payment URL to the frontend.
- **Automations are planned but not executed.** The LLM generates automation specifications (trigger + action), and they are displayed to the user, but they are not programmatically created via the monday.com API (which requires a separate Integrations API flow). This is clearly a scoped-out feature for the prototype.
- **Board visibility is hardcoded to `public`.** The `create_board` mutation always sets `board_kind: public`. A production implementation would derive this from account permissions or user preference.
- **The Discovery Summary PDF** is generated client-side from the `cta_payload` data. It is a structured readout of all collected discovery fields and the solution summary — formatted for CRM import or sales handoff, but not yet connected to a live CRM via API.

---
