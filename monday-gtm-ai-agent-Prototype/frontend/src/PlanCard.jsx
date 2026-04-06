import React, { useState } from "react";

/**
 * PlanCard
 *
 * Displays the AI-generated monday.com board plan with full context summary.
 * Two actions: approve (build it) or request an adjustment.
 *
 * Props:
 * payload     — the show_plan_card ui_action payload
 * onApprove   — () => void
 * onAdjust    — (feedbackText: string) => void
 * disabled    — boolean
 */

const TEMPLATE_LABELS = {
  sales_pipeline: "Sales Pipeline",
  project_mgmt: "Project Management",
  task_mgmt: "Task Management",
  operations: "Operations",
};

const COLUMN_TYPE_COLORS = {
  status: "bg-amber-100 text-amber-700",
  date: "bg-blue-100 text-blue-700",
  person: "bg-purple-100 text-purple-700",
  text: "bg-gray-100 text-gray-600",
  number: "bg-green-100 text-green-700",
  dropdown: "bg-orange-100 text-orange-700",
  timeline: "bg-cyan-100 text-cyan-700",
  checkbox: "bg-rose-100 text-rose-700",
};

function Tag({ children, className = "" }) {
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${className}`}
    >
      {children}
    </span>
  );
}

function Section({ title, children }) {
  return (
    <div className="space-y-2">
      <h4 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
        {title}
      </h4>
      {children}
    </div>
  );
}

export default function PlanCard({ payload, onApprove, onAdjust, disabled = false }) {
  const [showAdjustInput, setShowAdjustInput] = useState(false);
  const [adjustText, setAdjustText] = useState("");
  const [submitted, setSubmitted] = useState(false);

  if (!payload) return null;

  const {
    company_name,
    company_description,
    industry,
    team_type,
    use_case,
    pain_point,
    team_size,
    board_name,
    rationale,
    template,
    columns = [],
    groups = [],
    sample_items = [],
    automations = [],
  } = payload;

  function handleApprove() {
    setSubmitted(true);
    onApprove();
  }

  function handleAdjustSubmit() {
    const text = adjustText.trim();
    if (!text || disabled || submitted) return;
    setSubmitted(true);
    setShowAdjustInput(false);
    onAdjust(text);
  }

  function handleKeyDown(e) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleAdjustSubmit();
    }
  }

  const templateLabel = TEMPLATE_LABELS[template] || template;

  return (
    <div className="ml-9 mr-2 my-1">
      <div className="rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden">

        {/* ── Header ──────────────────────────────────────────────────────── */}
        <div className="bg-gradient-to-r from-purple-600 to-indigo-600 px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-purple-200 text-xs font-medium mb-1">Your Board Plan</p>
              <h3 className="text-white font-bold text-lg leading-snug">
                {board_name || "Custom Board"}
              </h3>
            </div>
            <Tag className="bg-white/20 text-white shrink-0 mt-0.5">
              {templateLabel}
            </Tag>
          </div>
        </div>

        <div className="px-5 py-4 space-y-5">

          {/* ── Context summary ─────────────────────────────────────────────── */}
          <Section title="About your team">
            <div className="bg-gray-50 rounded-xl p-3 space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-semibold text-gray-800">
                  {company_name}
                </span>
                {industry && (
                  <Tag className="bg-indigo-50 text-indigo-600">{industry}</Tag>
                )}
              </div>
              {company_description && (
                <p className="text-xs text-gray-500 leading-relaxed">
                  {company_description}
                </p>
              )}
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {team_type && (
                  <Tag className="bg-purple-50 text-purple-700">
                    👥 {team_type}
                  </Tag>
                )}
                {use_case && (
                  <Tag className="bg-blue-50 text-blue-700">
                    🎯 {use_case}
                  </Tag>
                )}
                {pain_point && (
                  <Tag className="bg-rose-50 text-rose-700">
                    ⚡ {pain_point}
                  </Tag>
                )}
                {team_size && (
                  <Tag className="bg-green-50 text-green-700">
                    📊 {team_size} people
                  </Tag>
                )}
              </div>
            </div>
          </Section>

          {/* ── Rationale ───────────────────────────────────────────────────── */}
          {rationale && (
            <div className="flex gap-2.5">
              <div className="w-1 shrink-0 rounded-full bg-purple-200 mt-0.5" />
              <p className="text-sm text-gray-600 leading-relaxed italic">
                {rationale}
              </p>
            </div>
          )}

          {/* ── Columns ─────────────────────────────────────────────────────── */}
          {columns.length > 0 && (
            <Section title={`Columns (${columns.length})`}>
              <div className="space-y-1.5">
                {columns.map((col, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-2.5 rounded-lg bg-gray-50 px-3 py-2"
                  >
                    <Tag
                      className={
                        COLUMN_TYPE_COLORS[col.type] ||
                        "bg-gray-100 text-gray-600"
                      }
                    >
                      {col.type}
                    </Tag>
                    <div className="flex-1 min-w-0">
                      <span className="text-sm font-medium text-gray-800">
                        {col.name}
                      </span>
                      {col.reason && (
                        <span className="text-xs text-gray-400 ml-1.5">
                          — {col.reason}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Section>
          )}

          {/* ── Groups + Sample items ────────────────────────────────────────── */}
          <div className="grid grid-cols-2 gap-4">
            {groups.length > 0 && (
              <Section title="Board groups">
                <div className="space-y-1">
                  {groups
                    .slice()
                    .sort((a, b) => (a.position || 0) - (b.position || 0))
                    .map((g, i) => (
                      <div
                        key={i}
                        className="flex items-center gap-2 text-sm text-gray-700"
                      >
                        <span className="w-5 h-5 rounded-full bg-purple-100 text-purple-600 text-xs font-bold flex items-center justify-center shrink-0">
                          {g.position || i + 1}
                        </span>
                        {g.name}
                      </div>
                    ))}
                </div>
              </Section>
            )}

            {sample_items.length > 0 && (
              <Section title="Sample items">
                <div className="space-y-1">
                  {sample_items.map((item, i) => (
                    <div
                      key={i}
                      className="flex items-center gap-2 text-sm text-gray-600"
                    >
                      <span className="text-gray-300">·</span>
                      <span className="truncate">{item}</span>
                    </div>
                  ))}
                </div>
              </Section>
            )}
          </div>

          {/* ── Automations ─────────────────────────────────────────────────── */}
          {automations.length > 0 && (
            <Section title={`Automations (${automations.length})`}>
              <div className="space-y-1.5">
                {automations.map((auto, i) => (
                  <div
                    key={i}
                    className="rounded-lg border border-amber-100 bg-amber-50 px-3 py-2"
                  >
                    <p className="text-xs font-semibold text-amber-800 mb-0.5">
                      ⚡ {auto.name}
                    </p>
                    <p className="text-xs text-amber-700">
                      <span className="font-medium">When</span> {auto.trigger}{" "}
                      <span className="font-medium">→</span> {auto.action}
                    </p>
                  </div>
                ))}
              </div>
            </Section>
          )}

          {/* ── Action buttons ───────────────────────────────────────────────── */}
          {!submitted && (
            <div className="pt-1 space-y-2">
              {!showAdjustInput ? (
                <div className="flex gap-2">
                  <button
                    onClick={handleApprove}
                    disabled={disabled}
                    className="
                      flex-1 px-4 py-3 rounded-xl bg-purple-600 hover:bg-purple-700
                      disabled:bg-gray-100 disabled:text-gray-300
                      text-white text-sm font-semibold
                      transition-all duration-150
                      focus:outline-none focus:ring-2 focus:ring-purple-500 focus:ring-offset-2
                    "
                  >
                    🚀 Looks good — build it!
                  </button>
                  <button
                    onClick={() => setShowAdjustInput(true)}
                    disabled={disabled}
                    className="
                      px-4 py-3 rounded-xl border border-gray-200 bg-white
                      hover:border-purple-300 hover:text-purple-700 hover:bg-purple-50
                      text-gray-600 text-sm font-medium
                      transition-all duration-150
                      focus:outline-none focus:ring-2 focus:ring-purple-400 focus:ring-offset-2
                      shrink-0
                    "
                  >
                    ✏️ Let me adjust
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <textarea
                    autoFocus
                    rows={2}
                    value={adjustText}
                    onChange={(e) => setAdjustText(e.target.value)}
                    onKeyDown={handleKeyDown}
                    disabled={disabled}
                    placeholder="What would you like to change? e.g. 'Add a priority column' or 'We have 3 stages not 5'"
                    className="
                      w-full resize-none rounded-xl border border-gray-200
                      px-4 py-3 text-sm text-gray-800 placeholder-gray-300
                      focus:outline-none focus:ring-2 focus:ring-purple-400 focus:border-transparent
                      transition-all duration-150 leading-relaxed
                    "
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={handleAdjustSubmit}
                      disabled={!adjustText.trim() || disabled}
                      className="
                        flex-1 px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700
                        disabled:bg-gray-100 disabled:text-gray-300
                        text-white text-sm font-semibold
                        transition-all duration-150
                        focus:outline-none focus:ring-2 focus:ring-purple-500 focus:ring-offset-2
                      "
                    >
                      Send feedback
                    </button>
                    <button
                      onClick={() => {
                        setShowAdjustInput(false);
                        setAdjustText("");
                      }}
                      className="px-4 py-2.5 rounded-xl border border-gray-200 text-gray-400 hover:text-gray-600 text-sm transition-colors"
                    >
                      Cancel
                    </button>
                  </div>
                  <p className="text-xs text-gray-300 ml-1">Enter to send · Shift+Enter for newline</p>
                </div>
              )}
            </div>
          )}

          {submitted && (
            <div className="pt-1 text-center text-sm text-gray-400 italic">
              Processing your response…
            </div>
          )}
        </div>
      </div>
    </div>
  );
}