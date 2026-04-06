import React, { useState } from "react";
import EntryScreen from "./EntryScreen.jsx";
import ChatView from "./ChatView.jsx";

const DEFAULT_STATE = {
  session: {
    id: null,
    started_at: null,
    current_step: "idle",
  },
  company: {
    name: null,
    enrichment: {
      industry: null,
      business_type: null,
      size_hint: null,
      confidence: null,
      confirmed: false,
    },
  },
  discovery: {
    team_type: null,
    use_case: null,
    pain_point: null,
    team_size: null,
  },
  plan: {
    approved: false,
    board_name: null,
    template: null,
    columns: [],
    groups: [],
    automations: [],
    rationale: null,
  },
  board: {
    id: null,
    url: null,
    version: 0,
  },
  refinement: {
    round: 0,
    history: [],
  },
  ui: {
    voice_enabled: false,
    current_view: "chat",
  },
};

export default function App() {
  const [view, setView] = useState("entry"); // "entry" | "chat"
  const [agentState, setAgentState] = useState(DEFAULT_STATE);

  function handleStart() {
    setAgentState((prev) => ({
      ...prev,
      session: { ...prev.session, current_step: "company" },
    }));
    setView("chat");
  }

  return (
    <div className="min-h-screen bg-white">
      {view === "entry" && <EntryScreen onStart={handleStart} />}

      {view === "chat" && (
        <div className="flex flex-col h-screen">
          {/* Clean top nav — no phase label, no sidebar links */}
          <header className="h-14 border-b border-gray-100 flex items-center px-6 gap-3 shrink-0 bg-white shadow-sm">
            <span className="font-bold text-lg text-gray-900 tracking-tight">
              monday<span className="text-purple-600">.ai</span>
            </span>
          </header>

          {/* Full-width chat — no sidebar, inspector is inside ChatView */}
          <div className="flex flex-1 overflow-hidden">
            <main className="flex-1 flex flex-col overflow-hidden">
              <ChatView
                initialState={agentState}
                onStateUpdate={setAgentState}
              />
            </main>
          </div>
        </div>
      )}
    </div>
  );
}
