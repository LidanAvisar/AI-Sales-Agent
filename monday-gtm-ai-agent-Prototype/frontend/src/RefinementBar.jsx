import React, { useRef, useState } from "react";

/**
 * RefinementBar — 
 *
 * Shown below the explanation bubble once the board is live.
 * Lets the user send free-text refinement requests OR click a chip to
 * pre-fill the input with a common action.
 *
 * Props:
 *   onSubmit(message: string)  — called when the user sends a refinement
 *   onDone()                   — called when the user clicks "Done"
 *   disabled  boolean          — disable input + buttons while loading
 */

const CHIPS = [
  { label: "+ Add column",      prefill: "Add a new column called " },
  { label: "Rename a stage",    prefill: "Rename the stage " },
  { label: "Simplify",          prefill: "Simplify the board — remove optional columns" },
  { label: "+ Add automation",  prefill: "Add an automation that " },
];

export default function RefinementBar({ onSubmit, onDone, disabled = false }) {
  const [value, setValue]   = useState("");
  const inputRef            = useRef(null);

  function handleChip(prefill) {
    setValue(prefill);
    // Move cursor to end so the user can type right away
    requestAnimationFrame(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        const len = prefill.length;
        inputRef.current.setSelectionRange(len, len);
      }
    });
  }

  function handleSend() {
    const trimmed = value.trim();
    if (!trimmed || disabled) return;
    onSubmit(trimmed);
    setValue("");
  }

  function handleKeyDown(e) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  return (
    <div className="ml-9 mr-2 my-2">
      <div className="rounded-2xl border border-purple-100 bg-purple-50 overflow-hidden shadow-sm">

        {/* ── Header ────────────────────────────────────────────────────────── */}
        <div className="px-4 pt-3 pb-2 flex items-center gap-2">
          <span className="text-xs font-semibold text-purple-700 uppercase tracking-wide">
            Refine your board
          </span>
          <span className="ml-auto text-xs text-purple-400">
            changes apply live
          </span>
        </div>

        {/* ── Quick-action chips ─────────────────────────────────────────────── */}
        <div className="px-4 pb-2 flex flex-wrap gap-1.5">
          {CHIPS.map((chip) => (
            <button
              key={chip.label}
              onClick={() => handleChip(chip.prefill)}
              disabled={disabled}
              className="
                px-3 py-1.5 rounded-xl
                bg-white border border-purple-200
                text-purple-700 text-xs font-medium
                hover:bg-purple-100 hover:border-purple-300
                disabled:opacity-40 disabled:cursor-not-allowed
                transition-all duration-150
                focus:outline-none focus:ring-2 focus:ring-purple-400 focus:ring-offset-1
              "
            >
              {chip.label}
            </button>
          ))}
        </div>

        {/* ── Text input + Send ──────────────────────────────────────────────── */}
        <div className="px-4 pb-3 flex gap-2 items-end">
          <input
            ref={inputRef}
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={disabled}
            placeholder="What would you like to change?"
            className="
              flex-1 rounded-xl border border-purple-200 bg-white
              px-3 py-2 text-sm text-gray-800 placeholder-gray-400
              focus:outline-none focus:ring-2 focus:ring-purple-400 focus:border-transparent
              disabled:opacity-50
              transition-all duration-150
            "
          />
          <button
            onClick={handleSend}
            disabled={!value.trim() || disabled}
            className="
              px-4 py-2 rounded-xl
              bg-purple-600 hover:bg-purple-700
              disabled:bg-gray-200 disabled:text-gray-400
              text-white text-sm font-semibold shrink-0
              transition-all duration-150
              focus:outline-none focus:ring-2 focus:ring-purple-500 focus:ring-offset-1
            "
          >
            Apply
          </button>
        </div>

        {/* ── Divider + Done button ─────────────────────────────────────────── */}
        <div className="px-4 pb-4">
          <div className="border-t border-purple-100 pt-3">
            <button
              onClick={onDone}
              disabled={disabled}
              className="
                w-full flex items-center justify-center gap-2
                px-4 py-2.5 rounded-xl
                border-2 border-emerald-200 bg-white
                hover:border-emerald-400 hover:bg-emerald-50
                text-emerald-700 text-sm font-semibold
                disabled:opacity-40 disabled:cursor-not-allowed
                transition-all duration-150
                focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:ring-offset-1
              "
            >
              <CheckCircleIcon />
              <span>Done — show me next steps</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Icons ─────────────────────────────────────────────────────────────────────

function CheckCircleIcon() {
  return (
    <svg
      className="w-4 h-4 shrink-0"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    </svg>
  );
}
