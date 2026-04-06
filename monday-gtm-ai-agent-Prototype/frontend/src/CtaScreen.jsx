/**
 * CtaScreen.jsx —
 *
 *  • Dynamic pricing badge ("Recommended for you: [Plan Name]") driven by
 *    the `pricing` object in the CTA payload.
 *  • Noa's one-sentence sales rationale rendered below the badge.
 *  • "Download Sales Discovery Summary (PDF)" button that generates a
 *    professional, corporate-style Discovery Brief entirely client-side
 *    (no server round-trip, no external PDF library dependency).
 *
 * Layout: Two-column side-by-side on md+ screens; single column on mobile.
 *  persona and Speaker Icon are preserved in ChatView.jsx.
 */

import React, { useState } from "react";

const VALID_COUPON = "Lidan100";
const FREE_ROUNDS  = 2;

// ── Automation guide steps ────────────────────────────────────────────────────

const AUTOMATION_GUIDE = [
  {
    step: 1,
    title: "Open your board",
    body: "Navigate to your board in monday.com and click the **Automate** button in the top-right corner.",
  },
  {
    step: 2,
    title: "Browse the recipe library",
    body: 'Search for your trigger — e.g. "When status changes" — and select a pre-built recipe.',
  },
  {
    step: 3,
    title: "Configure the trigger",
    body: 'Choose which column and value should fire the automation — e.g. Status = "Done".',
    locked: true,
  },
  {
    step: 4,
    title: "Set the action",
    body: "Define what happens next — notify a person, move an item, or send an email.",
    locked: true,
  },
  {
    step: 5,
    title: "Test & activate",
    body: "Click **Activate** and trigger the condition manually once to confirm it fires.",
    locked: true,
  },
];

// ── PDF Generation (Phase 10) ─────────────────────────────────────────────────
//
// Pure HTML-to-blob approach: we build a styled HTML document as a string,
// convert it to a Blob, and trigger a download via a temporary <a> tag.
// No external library required.

function escHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildDiscoveryBriefHtml({ discovery, solution, pricing, refinementHistory, boardName }) {
  const now        = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
  const columnsStr = (solution.columns || []).filter(Boolean).join(", ") || "—";
  const groupsStr  = (solution.groups  || []).filter(Boolean).join(" → ") || "—";
  const autoStr    = (solution.automations || []).filter(Boolean).join("; ") || "None planned";

  const historyRows = (refinementHistory || []).map(
    (h) => `
      <tr>
        <td class="td">Round ${escHtml(h.round)}</td>
        <td class="td">${escHtml(h.user_request)}</td>
        <td class="td">${(h.changes_applied || []).map(escHtml).join(", ")}</td>
      </tr>`
  ).join("") || `<tr><td class="td" colspan="3" style="color:#888;font-style:italic;">No refinements recorded</td></tr>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>Sales Discovery Brief — ${escHtml(discovery.company_name || boardName)}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: "Helvetica Neue", Helvetica, Arial, sans-serif;
    font-size: 12px;
    color: #1a1a2e;
    background: #fff;
    padding: 48px 56px;
    line-height: 1.6;
  }
  /* Header */
  .header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    border-bottom: 3px solid #6c47ff;
    padding-bottom: 18px;
    margin-bottom: 28px;
  }
  .logo-block .logo-title {
    font-size: 20px;
    font-weight: 800;
    color: #6c47ff;
    letter-spacing: -0.5px;
  }
  .logo-block .logo-sub {
    font-size: 10px;
    color: #888;
    letter-spacing: 1px;
    text-transform: uppercase;
    margin-top: 2px;
  }
  .meta { text-align: right; font-size: 10px; color: #888; }
  .meta .doc-title { font-size: 13px; font-weight: 700; color: #1a1a2e; margin-bottom: 4px; }
  /* Section */
  .section { margin-bottom: 28px; }
  .section-title {
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 1.5px;
    color: #6c47ff;
    border-bottom: 1px solid #e8e4ff;
    padding-bottom: 5px;
    margin-bottom: 12px;
  }
  /* Two-column grid */
  .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
  .field-label { font-size: 9px; font-weight: 700; text-transform: uppercase; color: #aaa; letter-spacing: 0.8px; margin-bottom: 3px; }
  .field-value { font-size: 12px; color: #1a1a2e; }
  /* Pricing badge */
  .pricing-badge {
    display: inline-block;
    background: #f0ebff;
    color: #5a2ddd;
    border: 1px solid #d4c5ff;
    border-radius: 6px;
    padding: 3px 10px;
    font-size: 11px;
    font-weight: 700;
    margin-bottom: 8px;
  }
  .rationale-box {
    background: #fafafa;
    border-left: 3px solid #6c47ff;
    padding: 10px 14px;
    border-radius: 0 6px 6px 0;
    font-size: 11px;
    color: #333;
    font-style: italic;
    margin-top: 10px;
  }
  /* Table */
  table { width: 100%; border-collapse: collapse; }
  th {
    background: #6c47ff;
    color: #fff;
    font-size: 9px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.8px;
    padding: 7px 10px;
    text-align: left;
  }
  .td {
    padding: 7px 10px;
    border-bottom: 1px solid #f0f0f0;
    vertical-align: top;
    font-size: 11px;
  }
  tr:nth-child(even) td { background: #fafafa; }
  /* Pain pill */
  .pill {
    display: inline-block;
    background: #fff3e8;
    color: #c45000;
    border: 1px solid #ffd6b0;
    border-radius: 20px;
    padding: 2px 10px;
    font-size: 10px;
    font-weight: 600;
  }
  /* Footer */
  .footer {
    margin-top: 48px;
    border-top: 1px solid #eee;
    padding-top: 14px;
    display: flex;
    justify-content: space-between;
    font-size: 9px;
    color: #bbb;
  }
  .confidential { font-weight: 700; color: #c00; letter-spacing: 0.8px; }
</style>
</head>
<body>

<!-- ── Header ─────────────────────────────────────────────────────────────── -->
<div class="header">
  <div class="logo-block">
    <div class="logo-title">monday.com</div>
    <div class="logo-sub">Sales Intelligence · AI Agent by Noa (נועה)</div>
  </div>
  <div class="meta">
    <div class="doc-title">Sales Discovery Brief</div>
    <div>Prepared: ${escHtml(now)}</div>
    <div>Status: <strong>Internal — Sales Rep Use Only</strong></div>
  </div>
</div>

<!-- ── Section 1: Customer Profile ───────────────────────────────────────── -->
<div class="section">
  <div class="section-title">1 · Customer Profile</div>
  <div class="grid-2">
    <div>
      <div class="field-label">Company Name</div>
      <div class="field-value">${escHtml(discovery.company_name || "—")}</div>
    </div>
    <div>
      <div class="field-label">Industry</div>
      <div class="field-value">${escHtml(discovery.industry || "—")}</div>
    </div>
    <div>
      <div class="field-label">Business Type</div>
      <div class="field-value">${escHtml(discovery.business_type || "—")}</div>
    </div>
    <div>
      <div class="field-label">Team Size</div>
      <div class="field-value">${escHtml(discovery.team_size || "—")}</div>
    </div>
    <div>
      <div class="field-label">Primary Team</div>
      <div class="field-value">${escHtml(discovery.team_type || "—")}</div>
    </div>
    <div>
      <div class="field-label">Core Use Case</div>
      <div class="field-value">${escHtml(discovery.use_case || "—")}</div>
    </div>
  </div>
</div>

<!-- ── Section 2: Pain Points ─────────────────────────────────────────────── -->
<div class="section">
  <div class="section-title">2 · Identified Pain Points</div>
  <p style="margin-bottom:8px;">The following challenge was surfaced during the AI discovery session:</p>
  <span class="pill">${escHtml(discovery.pain_point || "Not specified")}</span>
  ${discovery.use_case ? `<p style="margin-top:12px;font-size:11px;color:#555;">The team is primarily looking to manage <strong>${escHtml(discovery.use_case)}</strong>. This aligns with monday.com's core value proposition for ${escHtml(discovery.team_type || "their team")} teams.</p>` : ""}
</div>

<!-- ── Section 3: Proposed Solution ──────────────────────────────────────── -->
<div class="section">
  <div class="section-title">3 · Proposed Solution</div>

  <div class="grid-2" style="margin-bottom:16px;">
    <div>
      <div class="field-label">Board Name</div>
      <div class="field-value">${escHtml(solution.board_name || boardName || "—")}</div>
    </div>
    <div>
      <div class="field-label">Template Base</div>
      <div class="field-value">${escHtml(solution.template || "Custom")}</div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width:30%">Component</th>
        <th>Detail</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td class="td"><strong>Columns</strong></td>
        <td class="td">${escHtml(columnsStr)}</td>
      </tr>
      <tr>
        <td class="td"><strong>Board Workflow</strong></td>
        <td class="td">${escHtml(groupsStr)}</td>
      </tr>
      <tr>
        <td class="td"><strong>Planned Automations</strong></td>
        <td class="td">${escHtml(autoStr)}</td>
      </tr>
      ${solution.board_url ? `<tr><td class="td"><strong>Live Board URL</strong></td><td class="td"><a href="${escHtml(solution.board_url)}" style="color:#6c47ff;">${escHtml(solution.board_url)}</a></td></tr>` : ""}
    </tbody>
  </table>

  ${solution.rationale ? `<div style="margin-top:12px;"><div class="field-label">Board Rationale</div><p style="font-size:11px;color:#444;margin-top:4px;">${escHtml(solution.rationale)}</p></div>` : ""}
</div>

<!-- ── Section 4: Recommended Plan ───────────────────────────────────────── -->
<div class="section">
  <div class="section-title">4 · Recommended Plan &amp; Pricing</div>
  <div class="pricing-badge">⭐ Recommended for you: ${escHtml(pricing.plan_name)} Plan</div>
  <div class="grid-2">
    <div>
      <div class="field-label">Plan</div>
      <div class="field-value" style="font-weight:700;">${escHtml(pricing.plan_name)}</div>
    </div>
    <div>
      <div class="field-label">Price</div>
      <div class="field-value">${escHtml(pricing.price_label)}</div>
    </div>
    <div>
      <div class="field-label">Pricing Page</div>
      <div class="field-value"><a href="${escHtml(pricing.pricing_url)}" style="color:#6c47ff;">${escHtml(pricing.pricing_url)}</a></div>
    </div>
  </div>
  <div class="rationale-box">${escHtml(pricing.rationale.replace(/\*\*/g, ""))}</div>
</div>

<!-- ── Section 5: Session History ─────────────────────────────────────────── -->
<div class="section">
  <div class="section-title">5 · Refinement &amp; Session History</div>
  <table>
    <thead>
      <tr>
        <th style="width:12%">Round</th>
        <th style="width:44%">User Request</th>
        <th>Changes Applied</th>
      </tr>
    </thead>
    <tbody>
      ${historyRows}
    </tbody>
  </table>
</div>

<!-- ── Footer ─────────────────────────────────────────────────────────────── -->
<div class="footer">
  <div class="confidential">CONFIDENTIAL — FOR INTERNAL USE ONLY</div>
  <div>Generated by monday.com AI Sales Agent (Noa · נועה) · ${escHtml(now)}</div>
</div>

</body>
</html>`;
}

function downloadDiscoveryBrief(ctaPayload, boardName) {
  const html = buildDiscoveryBriefHtml({
    discovery:          ctaPayload.discovery          || {},
    solution:           ctaPayload.solution           || {},
    pricing:            ctaPayload.pricing            || { plan_name: "Standard", price_label: "$12/seat/mo", pricing_url: "https://monday.com/pricing", rationale: "" },
    refinementHistory:  ctaPayload.refinement_history || [],
    boardName:          boardName || "Your Board",
  });

  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement("a");
  a.href     = url;
  a.download = `monday-discovery-brief-${(ctaPayload.discovery?.company_name || "client").replace(/\s+/g, "-").toLowerCase()}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// ── Small helpers ─────────────────────────────────────────────────────────────

function CheckItem({ text }) {
  return (
    <div className="flex items-start gap-2.5">
      <div className="mt-0.5 w-4 h-4 rounded-full bg-emerald-100 flex items-center justify-center shrink-0">
        <CheckIcon className="w-2.5 h-2.5 text-emerald-600" />
      </div>
      <p className="text-sm text-gray-700 leading-relaxed">{text}</p>
    </div>
  );
}

function FormattedText({ text }) {
  if (!text) return null;
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((part, i) =>
        part.startsWith("**") && part.endsWith("**")
          ? <strong key={i} className="font-semibold">{part.slice(2, -2)}</strong>
          : <span key={i}>{part}</span>
      )}
    </>
  );
}

// ── Paywall banner ────────────────────────────────────────────────────────────

function PaywallBanner({ roundsUsed }) {
  return (
    <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2.5 mb-4 flex items-start gap-2.5">
      <span className="text-base leading-none mt-0.5">🔒</span>
      <div>
        <p className="text-xs font-semibold text-amber-800">Free limit reached</p>
        <p className="text-xs text-amber-600 leading-relaxed mt-0.5">
          You used {roundsUsed} of {FREE_ROUNDS} free AI edits.
          Enter a coupon or start a trial to keep refining.
        </p>
      </div>
    </div>
  );
}

// ── Phase 10: Pricing badge + Noa rationale ───────────────────────────────────

function PricingRecommendation({ pricing }) {
  if (!pricing?.plan_name) return null;

  const badgeColors = {
    Standard:   "bg-blue-50 border-blue-200 text-blue-700",
    Pro:        "bg-purple-50 border-purple-200 text-purple-700",
    Enterprise: "bg-amber-50 border-amber-200 text-amber-700",
  };
  const badgeClass = badgeColors[pricing.plan_name] || "bg-gray-50 border-gray-200 text-gray-700";

  return (
    <div className="space-y-2">
      {/* Badge */}
      <div className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-bold ${badgeClass}`}>
        <span>⭐</span>
        <span>Recommended for you: {pricing.plan_name} Plan</span>
        {pricing.price_label && (
          <span className="opacity-60 font-normal">· {pricing.price_label}</span>
        )}
      </div>

      {/* Noa's rationale */}
      {pricing.rationale && (
        <div className="flex items-start gap-2 bg-gray-50 rounded-xl px-3 py-2.5 border border-gray-100">
          <span className="text-sm shrink-0">💬</span>
          <p className="text-xs text-gray-600 leading-relaxed italic">
            <FormattedText text={pricing.rationale} />
          </p>
        </div>
      )}
    </div>
  );
}

// ── Left card: Subscription / Trial ──────────────────────────────────────────

function SubscriptionCard({
  boardName, columnCount, automationCount, boardUrl,
  roundsUsed, isUnlocked, onUnlock, onCopyLink, onStartOver,
  pricing, ctaPayload,
}) {
  const [downloading, setDownloading] = useState(false);

  function handleDownloadPdf() {
    setDownloading(true);
    try {
      downloadDiscoveryBrief(ctaPayload, boardName);
    } finally {
      setTimeout(() => setDownloading(false), 1200);
    }
  }

  return (
    <div className="flex flex-col bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden flex-1 min-w-0">
      {/* Card header */}
      <div className="bg-gradient-to-br from-purple-600 to-indigo-600 px-5 py-5">
        <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center mb-3">
          <CheckIcon className="w-5 h-5 text-white" strokeWidth={2.5} />
        </div>
        <h2 className="text-white font-bold text-lg leading-snug">Your workspace is ready!</h2>
        <p className="text-purple-200 text-xs mt-1">{boardName} is live and waiting for your team.</p>
      </div>

      {/* Body */}
      <div className="px-5 py-5 flex flex-col flex-1 gap-4">
        {/* Show the paywall banner only after the free edits are consumed.
            >= 2 mirrors the backend gate in handle_refinement — 2 completed
            rounds means the next attempt will be blocked, so warn here. */}
        {!isUnlocked && roundsUsed >= 2 && <PaywallBanner roundsUsed={roundsUsed} />}

        {/* Pricing recommendation (Phase 10) */}
        <PricingRecommendation pricing={pricing} />

        {/* Summary checklist */}
        <div className="bg-gray-50 rounded-xl px-4 py-3.5 space-y-2.5">
          <CheckItem text={`${boardName} — fully built`} />
          <CheckItem text={columnCount > 0 ? `${columnCount} column${columnCount !== 1 ? "s" : ""} tailored for your team` : "Columns tailored for your team"} />
          <CheckItem text={automationCount > 0 ? `${automationCount} automation${automationCount !== 1 ? "s" : ""} designed` : "Board structure configured"} />
        </div>

        {/* CTA buttons */}
        <div className="flex flex-col gap-2 mt-auto">
          {/* Always drives to the trial/pricing page regardless of plan tier.
              Enterprise users land on pricing and self-select or contact sales
              from there — we never want to lose the conversion click. */}
          <a
            href="https://monday.com/pricing"
            target="_blank"
            rel="noopener noreferrer"
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-sm font-semibold shadow-sm transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:ring-offset-1"
          >
            <RocketIcon className="w-4 h-4" />
            Start free trial
            <ExternalIcon className="w-3.5 h-3.5 opacity-70" />
          </a>

          {boardUrl && (
            <button
              onClick={onCopyLink}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-gray-50 text-gray-700 text-sm font-semibold border border-gray-200 transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-gray-300 focus:ring-offset-1"
            >
              <ClipboardIcon className="w-4 h-4 text-gray-400" />
              Copy board link
            </button>
          )}

          {/* Phase 10: PDF Discovery Brief download */}
          <button
            onClick={handleDownloadPdf}
            disabled={downloading}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-gray-50 disabled:opacity-60 text-gray-600 text-sm font-semibold border border-gray-200 transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-gray-300 focus:ring-offset-1"
          >
            <DocumentIcon className="w-4 h-4 text-gray-400" />
            {downloading ? "Preparing…" : "Download Sales Discovery Summary"}
          </button>
        </div>

        {/* Coupon / Return to Chat */}
        <CouponField isUnlocked={isUnlocked} onUnlock={onUnlock} />

        {/* Board URL */}
        {boardUrl && (
          <a
            href={boardUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="block text-center text-xs text-purple-400 hover:text-purple-600 underline underline-offset-2 break-all transition-colors duration-150"
          >
            {boardUrl}
          </a>
        )}
      </div>

      {/* Footer */}
      <div className="px-5 pb-5 pt-1 border-t border-gray-50">
        <button
          onClick={onStartOver}
          className="flex items-center gap-1.5 text-xs text-gray-400 hover:text-gray-600 transition-colors duration-150 focus:outline-none focus:underline"
        >
          <RefreshIcon className="w-3 h-3" />
          Build another board
        </button>
      </div>
    </div>
  );
}

// ── Right card: Automation guide ──────────────────────────────────────────────

function AutomationGuideCard({ automations }) {
  const [showPayPrompt, setShowPayPrompt] = useState(false);

  const visibleSteps = AUTOMATION_GUIDE.filter((s) => !s.locked);
  const lockedCount  = AUTOMATION_GUIDE.filter((s) => s.locked).length;

  return (
    <div className="flex flex-col bg-white rounded-2xl border border-purple-100 shadow-sm overflow-hidden flex-1 min-w-0">
      {/* Card header */}
      <div className="bg-gradient-to-br from-purple-50 to-indigo-50 border-b border-purple-100 px-5 py-5">
        <div className="flex items-center gap-2 mb-1">
          <span className="text-lg">⚡</span>
          <h2 className="font-bold text-gray-800 text-base">Automation Setup Guide</h2>
        </div>
        <p className="text-xs text-purple-500">
          {automations.length > 0
            ? `${automations.length} automation${automations.length > 1 ? "s" : ""} planned for your board`
            : "Set up automations to save time"}
        </p>
      </div>

      {/* Automation names (if any) */}
      {automations.length > 0 && (
        <div className="px-5 pt-4">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Your automations</p>
          <div className="space-y-1.5">
            {automations.map((a, i) => (
              <div key={i} className="flex items-start gap-2 text-xs text-gray-600">
                <span className="mt-0.5 w-1.5 h-1.5 rounded-full bg-purple-400 shrink-0" />
                {a.name || a.trigger || String(a)}
              </div>
            ))}
          </div>
          <div className="mt-3 border-t border-gray-100" />
        </div>
      )}

      {/* Steps */}
      <div className="px-5 py-4 flex-1">
        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">How to set them up</p>
        <div className="space-y-3">
          {visibleSteps.map((s) => (
            <div key={s.step} className="flex gap-3">
              <div className="w-5 h-5 rounded-full bg-purple-100 text-purple-600 flex items-center justify-center text-xs font-bold shrink-0 mt-0.5">
                {s.step}
              </div>
              <div>
                <p className="text-xs font-semibold text-gray-700">{s.title}</p>
                <p className="text-xs text-gray-500 leading-relaxed mt-0.5">
                  <FormattedText text={s.body} />
                </p>
              </div>
            </div>
          ))}
        </div>

        {/* Locked steps teaser */}
        {lockedCount > 0 && (
          <div className="mt-4 rounded-xl bg-gray-50 border border-gray-100 px-4 py-3 text-center">
            <p className="text-xs text-gray-400 mb-1">
              🔒 {lockedCount} more step{lockedCount > 1 ? "s" : ""} locked
            </p>
            {!showPayPrompt ? (
              <button
                onClick={() => setShowPayPrompt(true)}
                className="mt-2 px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold transition-all duration-150"
              >
                Unlock full guide →
              </button>
            ) : (
              <div className="text-center px-4 mt-1">
                <p className="text-xs text-gray-500 mb-2">Start a free trial to unlock all steps.</p>
                <a
                  href="https://monday.com/pricing"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold transition-all duration-150"
                >
                  <RocketIcon className="w-3 h-3" />
                  Start free trial
                </a>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Coupon field ──────────────────────────────────────────────────────────────

function CouponField({ isUnlocked, onUnlock }) {
  const [code, setCode]         = useState("");
  const [error, setError]       = useState("");
  const [applying, setApplying] = useState(false);

  function handleApply() {
    const trimmed = code.trim();
    if (!trimmed) { setError("Please enter a coupon code."); return; }
    setApplying(true);
    setTimeout(() => {
      if (trimmed === VALID_COUPON) { setError(""); onUnlock(); }
      else setError("Invalid code. Please try again.");
      setApplying(false);
    }, 400);
  }

  function handleKeyDown(e) { if (e.key === "Enter") handleApply(); }

  if (isUnlocked) {
    return (
      <div className="flex flex-col gap-2">
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2.5 flex items-start gap-2.5">
          <span className="text-base leading-none mt-0.5">🎉</span>
          <div>
            <p className="text-xs font-semibold text-emerald-800">Coupon applied!</p>
            <p className="text-xs text-emerald-600 mt-0.5">Unlimited edits unlocked.</p>
          </div>
        </div>
        <button
          onClick={onUnlock}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-1"
        >
          <ChatIcon className="w-4 h-4" />
          Return to Chat
        </button>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center gap-2 mb-3">
        <div className="flex-1 h-px bg-gray-200" />
        <span className="text-xs text-gray-400 font-medium whitespace-nowrap">Have a coupon?</span>
        <div className="flex-1 h-px bg-gray-200" />
      </div>
      <div className="flex gap-2">
        <input
          type="text"
          value={code}
          onChange={(e) => { setCode(e.target.value); setError(""); }}
          onKeyDown={handleKeyDown}
          placeholder="Enter code…"
          className={`flex-1 px-3 py-2 rounded-xl border text-sm text-gray-800 placeholder-gray-300 focus:outline-none focus:ring-2 focus:ring-purple-400 focus:border-transparent transition-all duration-150 ${error ? "border-red-300 bg-red-50" : "border-gray-200 bg-white"}`}
        />
        <button
          onClick={handleApply}
          disabled={applying}
          className="px-3 py-2 rounded-xl shrink-0 bg-purple-600 hover:bg-purple-700 disabled:bg-gray-200 disabled:text-gray-400 text-white text-xs font-semibold transition-all duration-150"
        >
          {applying ? "…" : "Apply"}
        </button>
      </div>
      {error && (
        <p className="mt-1.5 text-xs text-red-500 flex items-center gap-1">
          <span>✕</span> {error}
        </p>
      )}
    </div>
  );
}

// ── Toast ─────────────────────────────────────────────────────────────────────

function Toast({ message, visible }) {
  return (
    <div className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-40 px-5 py-3 rounded-2xl bg-gray-900 text-white text-sm font-medium shadow-xl transition-all duration-300 ${visible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4 pointer-events-none"}`}>
      {message}
    </div>
  );
}

// ── Main export ───────────────────────────────────────────────────────────────

export default function CtaScreen({ state, isUnlocked, onUnlock, onStartOver, ctaPricing }) {
  const [toastVisible, setToastVisible] = useState(false);
  const [toastMsg, setToastMsg]         = useState("Board link copied! 🔗");

  const plan  = state?.plan       ?? {};
  const board = state?.board      ?? {};
  const ref   = state?.refinement ?? {};

  const boardName       = plan.board_name   ?? "Your Board";
  const columnCount     = (plan.columns     ?? []).length;
  const automations     = plan.automations  ?? [];
  const automationCount = automations.length;
  const boardUrl        = board.url         ?? null;
  const roundsUsed      = ref.round         ?? 0;

  // The full CTA payload is mirrored into state by the backend; fall back to
  // reconstructing enough of it from plan/board/discovery if needed.
  const session    = state?.session    ?? {};
  const discovery  = state?.discovery  ?? {};
  const company    = state?.company    ?? {};
  const enrichment = company.enrichment ?? {};

  // Pricing resolution — priority order
  const derivedPricing = (() => {
    const rawSize = (discovery.team_size || enrichment.size_hint || "").toLowerCase();
    const enterpriseHints = ["enterprise", "large", "100+", "mid-market"];
    if (enterpriseHints.some((h) => rawSize.includes(h))) {
      return { plan_name: "Enterprise", price_label: "Custom pricing", pricing_url: "https://monday.com/contact-sales", rationale: "" };
    }
    const mid = ["21-100", "21–100", "medium", "mid-size", "mid-market"];
    if (mid.some((h) => rawSize.includes(h))) {
      return { plan_name: "Pro", price_label: "$20 / seat / month", pricing_url: "https://monday.com/pricing?plan=pro", rationale: "" };
    }
    return { plan_name: "Standard", price_label: "$12 / seat / month", pricing_url: "https://monday.com/pricing?plan=standard", rationale: "" };
  })();

  // Reconstruct a minimal ctaPayload from state if the backend didn't embed it
  const ctaPayload = {
    board_name:       boardName,
    column_count:     columnCount,
    automation_count: automationCount,
    board_url:        boardUrl || "",
    is_unlocked:      isUnlocked,
    pricing: ctaPricing ?? session.cta_pricing ?? derivedPricing,
    discovery: {
      company_name:  company.name        || "",
      industry:      enrichment.industry || "",
      business_type: enrichment.business_type || "",
      team_size:     discovery.team_size || enrichment.size_hint || "",
      team_type:     discovery.team_type  || "",
      use_case:      discovery.use_case   || "",
      pain_point:    discovery.pain_point || "",
    },
    solution: {
      board_name:  boardName,
      template:    plan.template  || "",
      rationale:   plan.rationale || "",
      columns:     (plan.columns     || []).map((c) => c.name || c.title),
      groups:      (plan.groups      || []).map((g) => g.name || g.title),
      automations: (plan.automations || []).map((a) => a.name || a.trigger),
      board_url:   boardUrl || "",
    },
    refinement_history: ref.history || [],
  };

  // Prefer the pricing that the orchestrator computed and embedded in the payload
  // (it comes through state → session → cta_pricing or directly in ctaPayload).
  const pricing = ctaPayload.pricing;

  async function handleCopyLink() {
    if (!boardUrl) return;
    try { await navigator.clipboard.writeText(boardUrl); }
    catch {
      const el = document.createElement("textarea");
      el.value = boardUrl; el.style.cssText = "position:fixed;opacity:0";
      document.body.appendChild(el); el.select();
      document.execCommand("copy"); document.body.removeChild(el);
    }
    setToastMsg("Board link copied! 🔗");
    setToastVisible(true);
    setTimeout(() => setToastVisible(false), 2500);
  }

  return (
    /*
     * pt-12 gives breathing room above the cards after the "Session complete"
     * dashed separator that wraps this component in ChatView.jsx.
     */
    <div className="pt-12 pb-8 px-2">
      {/*
        * Two-column grid on md+ screens; single column on mobile.
        * items-stretch ensures both cards grow to equal height.
        */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">

        {/* Left: Subscription / success card */}
        <SubscriptionCard
          boardName={boardName}
          columnCount={columnCount}
          automationCount={automationCount}
          boardUrl={boardUrl}
          roundsUsed={roundsUsed}
          isUnlocked={isUnlocked}
          onUnlock={onUnlock}
          onCopyLink={handleCopyLink}
          onStartOver={onStartOver}
          pricing={pricing}
          ctaPayload={ctaPayload}
        />

        {/* Right: Automation guide card */}
        <AutomationGuideCard automations={automations} />

      </div>

      <Toast message={toastMsg} visible={toastVisible} />
    </div>
  );
}

// ── Icons ─────────────────────────────────────────────────────────────────────

function CheckIcon({ className, strokeWidth = 2 }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>;
}
function ExternalIcon({ className }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" /></svg>;
}
function RocketIcon({ className }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 00-2.91-.09z" /><path d="M12 15l-3-3a22 22 0 012-3.95A12.88 12.88 0 0122 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 01-4 2z" /><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0" /><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5" /></svg>;
}
function ClipboardIcon({ className }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M16 4h2a2 2 0 012 2v14a2 2 0 01-2 2H6a2 2 0 01-2-2V6a2 2 0 012-2h2" /><rect x="8" y="2" width="8" height="4" rx="1" ry="1" /></svg>;
}
function ChatIcon({ className }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" /></svg>;
}
function RefreshIcon({ className }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>;
}
function DocumentIcon({ className }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /><polyline points="10 9 9 9 8 9" /></svg>;
}
