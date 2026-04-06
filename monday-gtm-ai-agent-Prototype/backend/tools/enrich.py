"""
tools/enrich.py — LLM-powered company enrichment using Claude.

Calls Claude with the company name and returns structured JSON with
industry, business_type, size_hint, and confidence.
"""

from __future__ import annotations

import json
import os
import re

import anthropic

_client = anthropic.AsyncAnthropic()

_ENRICH_PROMPT = """\
You are a B2B market intelligence assistant.

Given a company name, infer its likely profile from your knowledge.
If you don't recognise the company, make your best inference from the name itself.

Company name: "{name}"

Respond with ONLY valid JSON — no explanation, no markdown, no backticks:
{{
  "industry": "<short industry label, e.g. 'SaaS', 'E-commerce', 'Healthcare', 'Fintech', 'Agency', 'Manufacturing', 'Education', 'Real Estate'>",
  "business_type": "<one of: B2B | B2C | B2B+B2C | unknown>",
  "size_hint": "<one of: startup | mid-size | enterprise | unknown>",
  "confidence": <float between 0.0 and 1.0>
}}

Rules:
- confidence reflects how certain you are about the inference (not about the company existing).
- If the name gives you strong signals, confidence can be 0.7–0.95.
- If the name is ambiguous or generic, use confidence < 0.6.
- Never fabricate specific facts; use "unknown" when genuinely unsure.
"""


async def enrich_company(name: str) -> dict:
    """
    Call Claude to infer company profile from its name.

    Returns a dict with keys: industry, business_type, size_hint, confidence.
    Falls back to all-unknown with confidence 0.0 on any error.
    """
    prompt = _ENRICH_PROMPT.format(name=name)

    try:
        message = await _client.messages.create(
            model="claude-sonnet-4-20250514",
            max_tokens=256,
            messages=[{"role": "user", "content": prompt}],
        )

        raw = message.content[0].text.strip()

        # Strip accidental markdown fences if the model adds them
        raw = re.sub(r"```[a-z]*", "", raw).strip().rstrip("`").strip()

        result = json.loads(raw)

        # Validate / normalise keys
        return {
            "industry": str(result.get("industry", "unknown")),
            "business_type": str(result.get("business_type", "unknown")),
            "size_hint": str(result.get("size_hint", "unknown")),
            "confidence": float(result.get("confidence", 0.0)),
        }

    except Exception as exc:  # noqa: BLE001
        # Never crash the main flow — return a safe fallback
        print(f"[enrich_company] error for '{name}': {exc}")
        return {
            "industry": "unknown",
            "business_type": "unknown",
            "size_hint": "unknown",
            "confidence": 0.0,
        }
