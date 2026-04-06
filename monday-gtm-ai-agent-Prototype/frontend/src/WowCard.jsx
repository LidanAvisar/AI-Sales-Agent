import React, { useState } from "react";

// ── Badge helpers ─────────────────────────────────────────────────────────────

const INDUSTRY_COLORS = {
  SaaS: "bg-blue-50 text-blue-700 border-blue-200",
  Fintech: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Healthcare: "bg-rose-50 text-rose-700 border-rose-200",
  "E-commerce": "bg-orange-50 text-orange-700 border-orange-200",
  Agency: "bg-violet-50 text-violet-700 border-violet-200",
  Manufacturing: "bg-slate-50 text-slate-700 border-slate-200",
  Education: "bg-yellow-50 text-yellow-700 border-yellow-200",
  "Real Estate": "bg-teal-50 text-teal-700 border-teal-200",
};

function industryColor(industry) {
  return (
    INDUSTRY_COLORS[industry] ||
    "bg-purple-50 text-purple-700 border-purple-200"
  );
}

const SIZE_LABELS = {
  startup: { label: "Startup", icon: "🌱" },
  "mid-size": { label: "Mid-size", icon: "🏢" },
  enterprise: { label: "Enterprise", icon: "🏛️" },
  unknown: { label: "Unknown size", icon: "?" },
};

const BIZ_LABELS = {
  B2B: { label: "B2B", color: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  B2C: { label: "B2C", color: "bg-pink-50 text-pink-700 border-pink-200" },
  "B2B+B2C": { label: "B2B + B2C", color: "bg-amber-50 text-amber-700 border-amber-200" },
  unknown: { label: "Unknown model", color: "bg-gray-50 text-gray-500 border-gray-200" },
};

function Badge({ children, className = "" }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${className}`}
    >
      {children}
    </span>
  );
}

// ── Confidence bar ────────────────────────────────────────────────────────────

function ConfidenceBar({ value }) {
  const pct = Math.round(value * 100);
  const color =
    pct >= 80 ? "bg-emerald-400" : pct >= 60 ? "bg-amber-400" : "bg-rose-400";
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-700 ${color}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="text-xs text-gray-400 font-mono w-8 text-right">
        {pct}%
      </span>
    </div>
  );
}

// ── Edit form ─────────────────────────────────────────────────────────────────

function EditForm({ initial, onSave, onCancel }) {
  const [industry, setIndustry] = useState(initial.industry || "");
  const [businessType, setBusinessType] = useState(initial.business_type || "B2B");
  const [sizeHint, setSizeHint] = useState(initial.size_hint || "startup");

  function handleSave() {
    onSave({ industry, business_type: businessType, size_hint: sizeHint });
  }

  return (
    <div className="mt-4 space-y-3">
      <div>
        <label className="text-xs font-semibold text-gray-500 uppercase tracking-widest block mb-1">
          Industry
        </label>
        <input
          type="text"
          value={industry}
          onChange={(e) => setIndustry(e.target.value)}
          placeholder="e.g. SaaS, Fintech, Agency…"
          className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm text-gray-800 
                     focus:outline-none focus:ring-2 focus:ring-purple-400 focus:border-transparent"
        />
      </div>

      <div>
        <label className="text-xs font-semibold text-gray-500 uppercase tracking-widest block mb-1">
          Business model
        </label>
        <div className="flex gap-2 flex-wrap">
          {["B2B", "B2C", "B2B+B2C"].map((val) => (
            <button
              key={val}
              onClick={() => setBusinessType(val)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all
                ${businessType === val
                  ? "bg-purple-600 text-white border-purple-600"
                  : "bg-white text-gray-500 border-gray-200 hover:border-purple-300"
                }`}
            >
              {val}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="text-xs font-semibold text-gray-500 uppercase tracking-widest block mb-1">
          Company size
        </label>
        <div className="flex gap-2 flex-wrap">
          {["startup", "mid-size", "enterprise"].map((val) => (
            <button
              key={val}
              onClick={() => setSizeHint(val)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all capitalize
                ${sizeHint === val
                  ? "bg-purple-600 text-white border-purple-600"
                  : "bg-white text-gray-500 border-gray-200 hover:border-purple-300"
                }`}
            >
              {SIZE_LABELS[val]?.icon} {SIZE_LABELS[val]?.label || val}
            </button>
          ))}
        </div>
      </div>

      <div className="flex gap-2 pt-1">
        <button
          onClick={handleSave}
          className="flex-1 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-sm font-semibold transition-colors"
        >
          Save & continue
        </button>
        <button
          onClick={onCancel}
          className="px-4 py-2 rounded-xl border border-gray-200 text-gray-400 text-sm hover:bg-gray-50 transition-colors"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

// ── Main WowCard component ───────────────────────────────────────────────────

/**
 * WowCard
 *
 * Props:
 *   payload     — { company_name, industry, business_type, size_hint, confidence }
 *   onConfirm   — () => void  — called when user clicks "Yes, that's us"
 *   onEdit      — (corrections: object) => void  — called when user saves edits
 */
export default function WowCard({ payload, onConfirm, onEdit }) {
  const [editing, setEditing] = useState(false);

  if (!payload) return null;

  const { company_name, industry, business_type, size_hint, confidence } = payload;
  const sizeInfo = SIZE_LABELS[size_hint] || SIZE_LABELS.unknown;
  const bizInfo = BIZ_LABELS[business_type] || BIZ_LABELS.unknown;

  function handleSaveEdit(corrections) {
    setEditing(false);
    onEdit(corrections);
  }

  return (
    <div className="flex justify-start">
      {/* AI avatar */}
      <div className="w-7 h-7 rounded-full bg-purple-100 flex items-center justify-center text-purple-600 text-xs font-bold shrink-0 mr-2 mt-1">
        AI
      </div>

      {/* Card */}
      <div
        className="
          max-w-sm w-full
          bg-white border border-gray-100
          rounded-2xl rounded-tl-sm
          shadow-sm shadow-gray-100
          overflow-hidden
        "
      >
        {/* Card header — gradient accent */}
        <div className="px-5 pt-5 pb-4 bg-gradient-to-br from-purple-50 to-white border-b border-gray-50">
          <p className="text-xs text-purple-400 font-semibold uppercase tracking-widest mb-1">
            We found your company
          </p>
          <h3 className="text-lg font-bold text-gray-900 leading-tight">
            {company_name}
          </h3>
        </div>

        {/* Card body */}
        <div className="px-5 py-4 space-y-4">
          {/* Badges */}
          <div className="flex flex-wrap gap-2">
            <Badge className={industryColor(industry)}>{industry}</Badge>
            <Badge className={bizInfo.color}>{bizInfo.label}</Badge>
            <Badge className="bg-gray-50 text-gray-600 border-gray-200">
              {sizeInfo.icon} {sizeInfo.label}
            </Badge>
          </div>

          {/* Confidence */}
          <div>
            <p className="text-xs text-gray-400 mb-1.5">Match confidence</p>
            <ConfidenceBar value={confidence} />
          </div>

          {/* Edit form or action buttons */}
          {editing ? (
            <EditForm
              initial={{ industry, business_type, size_hint }}
              onSave={handleSaveEdit}
              onCancel={() => setEditing(false)}
            />
          ) : (
            <div className="flex gap-2 pt-1">
              <button
                onClick={onConfirm}
                className="
                  flex-1 py-2.5 rounded-xl
                  bg-purple-600 hover:bg-purple-700 active:bg-purple-800
                  text-white text-sm font-semibold
                  transition-all duration-150
                  focus:outline-none focus:ring-2 focus:ring-purple-500 focus:ring-offset-1
                "
              >
                ✓ Yes, that's us
              </button>
              <button
                onClick={() => setEditing(true)}
                className="
                  flex-1 py-2.5 rounded-xl
                  border border-gray-200 hover:border-gray-300
                  bg-white hover:bg-gray-50
                  text-gray-500 text-sm font-medium
                  transition-all duration-150
                  focus:outline-none focus:ring-2 focus:ring-gray-300 focus:ring-offset-1
                "
              >
                ✎ Not quite
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
