#  AI Prompting & Logic Examples

---

## 1 System Prompt & Persona Construction

Each LLM call carries a **task-specific system prompt** — Role, output format, and constraints are defined per call.

**Enrichment — structured output contract:**
```python
"Respond with ONLY valid JSON — no explanation, no markdown:"
{
  "industry":      "<short label>",
  "business_type": "<B2B | B2C | B2B+B2C | unknown>",
  "size_hint":     "<startup | mid-size | enterprise | unknown>",
  "confidence":    <0.0 – 1.0>
}
```
> Embedding the schema in the prompt eliminates post-processing. The `confidence` float lets the orchestrator gate on data quality without a second LLM call.

**Dynamic context injection (discovery chips):**
```python
user_prompt = (
    f"Company: {company_name}\n"
    f"Industry: {industry}\n"
    f"Business type: {business_type}\n"
    + f"\nTask: {task_by_qid[qid]}"  # q2 / q3 / q4 specific
)
```
> The system prompt is fixed; only the user prompt changes per session. Results are cached in `session["dynamic_options"][qid]` — LLM called once per question, never twice.

---

## 2 Intent Parsing & State Transitions

**Discovery → Plan transition is data-driven, not message-driven:**
```python
def _is_discovery_complete(state) -> bool:
    disc = state.get("discovery") or {}
    return bool(
        disc.get("team_type") and
        disc.get("use_case")  and
        disc.get("pain_point")
    )
```
> The agent inspects state — not what the user said. This makes the flow robust to chip selections, free-text, and future question additions.

**Natural language → API parameters (refinement classifier):**
```python
# User: "add a column for budget"
# Claude Haiku returns:
{ "intent": "ADD_COLUMN", "params": { "name": "Budget", "type": "number" } }

# Orchestrator executes:
await add_column(board_id, col_name, col_type)  # → monday.com GraphQL mutation
```
> Classification (Haiku — fast/cheap) is separated from execution. The five-intent taxonomy (`ADD_COLUMN`, `RENAME_GROUP`, `ADD_AUTOMATION`, `SIMPLIFY`, `MAJOR_CHANGE`) keeps hallucinations out of scope.

---

## 3 Data Capture

**All answers route through a single function:**
```python
def store_answer(qid, answer, state):
    key      = DISCOVERY_QUESTIONS[qid]["key"]      # e.g. "team_type"
    store_in = DISCOVERY_QUESTIONS[qid]["store_in"] # "company" or "discovery"
    state.setdefault(store_in, {})[key] = answer
    return state
```
> Declarative routing — adding a question requires only a new `DISCOVERY_QUESTIONS` entry, no new handler code.

**Collected data drives the pricing recommendation:**
```python
if size <= 10:   plan = "Standard"   # $12/seat/month
elif size <= 50: plan = "Pro"        # $20/seat/month
else:            plan = "Enterprise" # custom

rationale = f"The {plan} plan unlocks the automation volume to tackle {pain_point}."
```
> Deterministic logic, personalised with LLM-collected fields. The same state object is serialised into the **Discovery Summary PDF** — giving a human AE full context with zero re-discovery.

---

## 4 Branching & Error Handling

**Paywall gate — fires before any LLM call:**
```python
if rounds_used >= 2 and not is_unlocked:
    return state, "You've used your 2 free AI edits.", {"type": "show_cta"}
```
> A locked user never consumes API tokens. `is_unlocked` allows a server-side unlock without client changes.

**Vague input — clarification before API mutation:**
```python
if not group_name or not new_name:
    return state, (
        "I didn't catch which group to rename. "
        "Try: \"Rename 'In Progress' to 'Active'\""
    ), {"type": "noop"}
```
> Null-checks fire before any GraphQL call, preventing mutations with empty parameters.

**LLM fallback chain — never breaks the flow:**
```python
async def _get_dynamic_options_async(qid, state):
    llm_opts = await _llm_discovery_options(qid, state)  # Claude Haiku
    if llm_opts:
        return llm_opts
    return _get_static_fallback_options(qid, state)      # industry table
    # caller uses DISCOVERY_QUESTIONS defaults if both return None
```
> A network timeout or missing API key degrades gracefully to progressively less personalised — but always functional — options.
