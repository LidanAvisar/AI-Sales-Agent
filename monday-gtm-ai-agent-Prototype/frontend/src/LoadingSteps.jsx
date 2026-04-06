import React, { useEffect, useRef, useState } from "react";
import confetti from "canvas-confetti";

/**
 * LoadingSteps
 *
 * Displays animated progress steps as the backend creates the monday.com board.
 * Each step streams in from the /agent/build SSE endpoint.
 * Fires canvas-confetti exactly once when done === true.
 *
 * Props:
 *   stages        — string[] of stage labels received so far
 *   boardUrl      — string | null — set when done
 *   boardName     — string | null
 *   automations   — array of { name, trigger, action } from the plan
 *   done          — boolean
 */

const STEP_DEFINITIONS = [
  { key: "board",   label: "Creating your board",  icon: "🏗️" },
  { key: "columns", label: "Adding columns",        icon: "📋" },
  { key: "groups",  label: "Setting up groups",     icon: "📂" },
  { key: "data",    label: "Adding sample data",    icon: "✨" },
  { key: "done",    label: "Done!",                 icon: "🎉" },
];

/**
 * Map a stage string from the backend to a STEP_DEFINITIONS key.
 * Order matters — more specific checks before broader ones.
 */
function matchStep(stage = "") {
  const s = stage.toLowerCase();
  if (s.includes("group"))                         return "groups";
  if (s.includes("column"))                        return "columns";
  if (s.includes("sample") || s.includes("data")) return "data";
  if (s.includes("done"))                          return "done";
  if (s.includes("creating") || s.includes("board")) return "board";
  return null;
}

/** Two-burst confetti cannon from the bottom corners. */
function fireConfetti() {
  const shared = {
    particleCount: 80,
    spread: 70,
    startVelocity: 55,
    ticks: 200,
    colors: ["#10b981", "#34d399", "#6ee7b7", "#a7f3d0", "#ffffff", "#fbbf24"],
    zIndex: 9999,
  };
  confetti({ ...shared, origin: { x: 0.15, y: 0.9 }, angle: 60 });
  confetti({ ...shared, origin: { x: 0.85, y: 0.9 }, angle: 120 });
  setTimeout(() => {
    confetti({
      ...shared,
      particleCount: 50,
      spread: 90,
      startVelocity: 40,
      origin: { x: 0.5, y: 0.85 },
      angle: 90,
    });
  }, 250);
}

export default function LoadingSteps({
  stages = [],
  boardUrl = null,
  boardName = null,
  automations = [],
  done = false,
}) {
  const [animatedKeys, setAnimatedKeys] = useState(new Set());
  // useRef so the guard survives re-renders without triggering another effect
  const confettiFiredRef = useRef(false);

  // Derive which step keys have been reached
  const reachedKeys = new Set(stages.map(matchStep).filter(Boolean));
  if (done) reachedKeys.add("done");

  // Animate each newly reached step with a tiny delay so CSS transitions fire
  useEffect(() => {
    reachedKeys.forEach((key) => {
      if (!animatedKeys.has(key)) {
        setTimeout(
          () => setAnimatedKeys((prev) => new Set([...prev, key])),
          50
        );
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stages.length, done]);

  // Fire confetti exactly once when done flips to true
  useEffect(() => {
    if (done && !confettiFiredRef.current) {
      confettiFiredRef.current = true;
      // Small delay so the final "Done!" step animates in first
      setTimeout(fireConfetti, 400);
    }
  }, [done]);

  const activeKey = done
    ? null
    : STEP_DEFINITIONS.find((s) => !animatedKeys.has(s.key))?.key ?? null;

  return (
    <div className="ml-9 mr-2 my-1">
      <div className="rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden">

        {/* Header */}
        <div className="bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-4">
          <p className="text-emerald-200 text-xs font-medium mb-1">Board creation</p>
          <h3 className="text-white font-bold text-base leading-snug">
            {done
              ? `${boardName || "Your board"} is ready! 🎉`
              : `Building ${boardName || "your board"}…`}
          </h3>
        </div>

        {/* Steps */}
        <div className="px-5 py-4 space-y-1">
          {STEP_DEFINITIONS.map((step, idx) => {
            const isReached = animatedKeys.has(step.key);
            const isActive  = step.key === activeKey;

            return (
              <div
                key={step.key}
                className={`
                  flex items-center gap-3 rounded-xl px-3 py-2.5
                  transition-all duration-500
                  ${isReached ? "bg-emerald-50" : isActive ? "bg-gray-50" : "bg-transparent"}
                `}
              >
                <div className={`
                  w-7 h-7 rounded-full flex items-center justify-center shrink-0
                  transition-all duration-300
                  ${isReached ? "bg-emerald-100" : isActive ? "bg-gray-100" : "bg-gray-50"}
                `}>
                  {isReached ? (
                    <CheckIcon />
                  ) : isActive ? (
                    <Spinner />
                  ) : (
                    <span className="text-gray-300 text-xs font-medium">{idx + 1}</span>
                  )}
                </div>

                <span className={`
                  text-sm font-medium transition-colors duration-300 flex items-center gap-1.5
                  ${isReached ? "text-emerald-700" : isActive ? "text-gray-700" : "text-gray-300"}
                `}>
                  <span>{step.icon}</span>
                  <span>{step.label}</span>
                </span>

                <span className="ml-auto text-xs font-medium">
                  {isReached && <span className="text-emerald-500">done</span>}
                  {isActive  && <span className="text-gray-400 animate-pulse">in progress…</span>}
                </span>
              </div>
            );
          })}
        </div>

        {/* Automations reminder */}
        {done && automations.length > 0 && (
          <div className="px-5 pb-4">
            <div className="rounded-xl border border-amber-100 bg-amber-50 px-4 py-3 space-y-2">
              <p className="text-xs font-semibold text-amber-800 flex items-center gap-1.5">
                <span>⚡</span>
                <span>One last step — add your automations manually</span>
              </p>
              <p className="text-xs text-amber-700 leading-relaxed">
                Your board structure is fully built. The automations below were designed
                for your team — open your board in monday.com and click the{" "}
                <strong className="font-semibold">Automations</strong> button to set them up:
              </p>
              <ul className="space-y-2 pt-0.5">
                {automations.map((auto, i) => (
                  <li key={i} className="rounded-lg bg-white border border-amber-100 px-3 py-2">
                    <p className="text-xs font-semibold text-amber-800 mb-0.5">{auto.name}</p>
                    <p className="text-xs text-amber-600">
                      <span className="font-medium">When</span> {auto.trigger}{" "}
                      <span className="font-medium">→</span> {auto.action}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {/* Open board button */}
        {done && boardUrl && (
          <div className="px-5 pb-5">
            <a
              href={boardUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="
                flex items-center justify-center gap-2 w-full
                px-4 py-3 rounded-xl
                bg-emerald-600 hover:bg-emerald-700
                text-white text-sm font-semibold
                transition-all duration-150
                focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-2
              "
            >
              <span>Open in monday.com</span>
              <ExternalIcon />
            </a>
            <p className="text-xs text-center text-gray-300 mt-2 font-mono truncate px-2">
              {boardUrl}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function CheckIcon() {
  return (
    <svg className="w-4 h-4 text-emerald-600" viewBox="0 0 20 20" fill="currentColor">
      <path
        fillRule="evenodd"
        d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
        clipRule="evenodd"
      />
    </svg>
  );
}

function Spinner() {
  return (
    <svg className="animate-spin h-4 w-4 text-teal-500" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
    </svg>
  );
}

function ExternalIcon() {
  return (
    <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
    </svg>
  );
}
