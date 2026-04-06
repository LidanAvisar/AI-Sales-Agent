import React, { useState } from "react";

/**
 * QuickPicks
 *
 * Renders a row of pill buttons for discovery questions.
 * Clicking a pill immediately submits it.
 * A "Type your own…" toggle reveals a free-text input when freeText is true.
 *
 * Props:
 *   options     — string[]         list of pill labels
 *   freeText    — boolean          show the free-text toggle
 *   onSubmit    — (value: string) => void
 *   disabled    — boolean          disable interaction while loading
 */
export default function QuickPicks({ options = [], freeText = true, onSubmit, disabled = false }) {
  const [showInput, setShowInput] = useState(false);
  const [customValue, setCustomValue] = useState("");
  const [selected, setSelected] = useState(null);

  function handlePill(option) {
    if (disabled || selected) return;
    setSelected(option);
    onSubmit(option);
  }

  function handleCustomSubmit() {
    const val = customValue.trim();
    if (!val || disabled || selected) return;
    setSelected(val);
    onSubmit(val);
  }

  function handleKeyDown(e) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleCustomSubmit();
    }
  }

  return (
    <div className="flex flex-col gap-2 pl-9 mt-1">
      {/* Pills */}
      <div className="flex flex-wrap gap-2">
        {options.map((opt) => {
          const isSelected = selected === opt;
          const isDimmed = selected && !isSelected;
          return (
            <button
              key={opt}
              onClick={() => handlePill(opt)}
              disabled={disabled || !!selected}
              className={`
                px-4 py-2 rounded-full text-sm font-medium border
                transition-all duration-200
                focus:outline-none focus:ring-2 focus:ring-purple-400 focus:ring-offset-1
                ${isSelected
                  ? "bg-purple-600 border-purple-600 text-white shadow-sm shadow-purple-200 scale-105"
                  : isDimmed
                  ? "bg-white border-gray-100 text-gray-300 cursor-default"
                  : "bg-white border-gray-200 text-gray-600 hover:border-purple-300 hover:text-purple-700 hover:bg-purple-50 active:scale-95 cursor-pointer"
                }
              `}
            >
              {opt}
            </button>
          );
        })}
      </div>

      {/* Free text toggle — only if not already selected and freeText enabled */}
      {freeText && !selected && (
        <div>
          {!showInput ? (
            <button
              onClick={() => setShowInput(true)}
              disabled={disabled}
              className="text-xs text-gray-400 hover:text-purple-500 transition-colors underline underline-offset-2 decoration-dotted focus:outline-none"
            >
              Type your own…
            </button>
          ) : (
            <div className="flex gap-2 items-center mt-1">
              <input
                type="text"
                autoFocus
                value={customValue}
                onChange={(e) => setCustomValue(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Type your answer…"
                disabled={disabled}
                className="
                  flex-1 px-3 py-2 rounded-xl border border-gray-200 text-sm text-gray-800
                  placeholder-gray-300 focus:outline-none focus:ring-2 focus:ring-purple-400
                  focus:border-transparent transition-all
                "
              />
              <button
                onClick={handleCustomSubmit}
                disabled={!customValue.trim() || disabled}
                className="
                  px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700
                  disabled:bg-gray-100 disabled:text-gray-300
                  text-white text-sm font-semibold transition-all
                  focus:outline-none focus:ring-2 focus:ring-purple-500 focus:ring-offset-1
                "
              >
                Send
              </button>
              <button
                onClick={() => { setShowInput(false); setCustomValue(""); }}
                className="text-xs text-gray-300 hover:text-gray-500 transition-colors px-1"
              >
                ✕
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
