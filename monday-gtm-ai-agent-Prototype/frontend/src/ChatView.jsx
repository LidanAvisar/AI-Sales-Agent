import React, { useEffect, useRef, useState } from "react";
import WowCard from "./WowCard.jsx";
import QuickPicks from "./QuickPicks.jsx";
import PlanCard from "./PlanCard.jsx";
import LoadingSteps from "./LoadingSteps.jsx";
import RefinementBar from "./RefinementBar.jsx";
import CtaScreen from "./CtaScreen.jsx";

// ── Persona config ────────────────────────────────────────────────────────────
// To use a real avatar image/GIF set AVATAR_URL to a valid URL string.
const AVATAR_URL  = null;
const AGENT_NAME  = "Noa";
const AGENT_TITLE = "Sales Representative";

const OPENING_MESSAGE =
  "Hey! I'm Noa, your personal monday.com setup specialist. I'll have your workspace ready in under 60 seconds — let's start with the basics. What's your company name?";

// ── State reset helper ────────────────────────────────────────────────────────

function buildResetState(existingState) {
  return {
    ...existingState,
    session:    {
      ...(existingState?.session ?? {}),
      current_step:    "company",
      dynamic_options: {},          // ← purge LLM chip cache for the new company
    },
    company:    {
      name: null, description: null,
      enrichment: { industry: null, business_type: null, size_hint: null, confidence: null, confirmed: false },
    },
    discovery:  { team_type: null, use_case: null, pain_point: null, team_size: null },
    plan:       { approved: false, board_name: null, template: null, rationale: null, columns: [], groups: [], sample_items: [], automations: [] },
    board:      { id: null, url: null, version: 0 },
    explanation:{ text: null },
    refinement: { round: 0, history: [] },
  };
}

// ── Agent Avatar ──────────────────────────────────────────────────────────────

function AgentAvatar({ size = "sm" }) {
  const dim = size === "lg" ? "w-10 h-10 text-sm" : "w-7 h-7 text-xs";
  if (AVATAR_URL) {
    return (
      <img src={AVATAR_URL} alt={AGENT_NAME}
        className={`${dim} rounded-full object-cover shrink-0 ring-2 ring-purple-100`}
      />
    );
  }
  return (
    <div className={`${dim} rounded-full bg-gradient-to-br from-purple-500 to-indigo-600 flex items-center justify-center font-bold text-white shrink-0 ring-2 ring-purple-100`}>
      {AGENT_NAME[0]}
    </div>
  );
}

// ── TTS speaker button ────────────────────────────────────────────────────────

function SpeakerButton({ text }) {
  const [speaking, setSpeaking] = useState(false);
  function handleClick() {
    if (speaking) { window.speechSynthesis.cancel(); setSpeaking(false); return; }
    const u = new SpeechSynthesisUtterance(text);
    u.onend  = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(u);
  }
  return (
    <button onClick={handleClick} title={speaking ? "Stop speaking" : "Read aloud"}
      className={`ml-2 p-1.5 rounded-full transition-all duration-150 shrink-0 ${speaking ? "bg-purple-100 text-purple-600" : "bg-gray-100 text-gray-400 hover:bg-gray-200 hover:text-gray-600"}`}
    >
      {speaking ? <StopIcon /> : <SpeakerIcon />}
    </button>
  );
}

// ── Open Board button ─────────────────────────────────────────────────────────

function OpenBoardButton({ boardUrl, boardName }) {
  if (!boardUrl) return null;
  return (
    <div className="ml-9 mr-2 mt-1">
      <a href={boardUrl} target="_blank" rel="noopener noreferrer"
        className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-all duration-150 shadow-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-2"
      >
        <span>Open {boardName || "your board"} →</span>
        <ExternalIcon />
      </a>
    </div>
  );
}

// ── Star Rating ───────────────────────────────────────────────────────────────

function StarRating({ onRate }) {
  const [hovered, setHovered]   = useState(0);
  const [selected, setSelected] = useState(0);
  const labels = ["", "Poor", "Fair", "Good", "Great", "Excellent!"];
  function handleSelect(val) { setSelected(val); onRate?.(val); }
  return (
    <div className="ml-9 mr-2 my-2">
      <div className="rounded-2xl border border-gray-200 bg-white shadow-sm px-5 py-4">
        <p className="text-sm font-semibold text-gray-700 mb-1">How was your experience?</p>
        <p className="text-xs text-gray-400 mb-3">Rate your session with {AGENT_NAME}</p>
        <div className="flex items-center gap-1 mb-2">
          {[1, 2, 3, 4, 5].map((star) => (
            <button key={star}
              onMouseEnter={() => setHovered(star)} onMouseLeave={() => setHovered(0)}
              onClick={() => handleSelect(star)}
              className="text-2xl transition-transform duration-100 hover:scale-125 focus:outline-none"
              aria-label={`Rate ${star} out of 5`}
            >
              <span className={star <= (hovered || selected) ? "text-amber-400" : "text-gray-200"}>★</span>
            </button>
          ))}
          {(hovered || selected) > 0 && (
            <span className="ml-2 text-sm font-medium text-amber-600">{labels[hovered || selected]}</span>
          )}
        </div>
        {selected > 0 && <p className="text-xs text-emerald-600 font-medium">✓ Thanks for your feedback!</p>}
      </div>
    </div>
  );
}

// ── FormattedText — renders **bold** and bullet lines ────────────────────────

function FormattedText({ text }) {
  if (!text) return null;
  const lines = text.split("\n");
  return (
    <div className="space-y-1">
      {lines.map((line, i) => {
        if (!line.trim()) return <div key={i} className="h-1" />;
        const isBullet = /^[-•*]\s/.test(line.trim());
        const content  = isBullet ? line.trim().replace(/^[-•*]\s/, "") : line;
        const parts    = content.split(/(\*\*[^*]+\*\*)/g);
        const rendered = parts.map((part, j) =>
          part.startsWith("**") && part.endsWith("**")
            ? <strong key={j} className="font-semibold">{part.slice(2, -2)}</strong>
            : part
        );
        if (isBullet) {
          return (
            <div key={i} className="flex items-start gap-2">
              <span className="mt-1 w-1.5 h-1.5 rounded-full bg-purple-400 shrink-0" />
              <span>{rendered}</span>
            </div>
          );
        }
        return <p key={i}>{rendered}</p>;
      })}
    </div>
  );
}

// ── Message bubble ────────────────────────────────────────────────────────────

function MessageBubble({ role, text, wowPayload, onWowConfirm, onWowEdit, showSpeaker }) {
  const isAgent = role === "agent";
  if (isAgent && wowPayload) return <WowCard payload={wowPayload} onConfirm={onWowConfirm} onEdit={onWowEdit} />;
  return (
    <div className={`flex ${isAgent ? "justify-start items-start" : "justify-end"}`}>
      {isAgent && <AgentAvatar />}
      <div className={`max-w-sm px-4 py-3 rounded-2xl text-sm leading-relaxed ${isAgent ? "ml-2 bg-gray-100 text-gray-800 rounded-tl-sm" : "bg-purple-600 text-white rounded-tr-sm"}`}>
        {isAgent ? <FormattedText text={text} /> : text}
      </div>
      {isAgent && showSpeaker && text && <SpeakerButton text={text} />}
    </div>
  );
}

// ── Quick Actions dropdown menu ───────────────────────────────────────────────
// Contains: Contact Representative + State Inspector toggle.

function QuickActionsMenu({ onContactRep, onToggleInspector, inspectorActive }) {
  const [open, setOpen] = useState(false);
  const menuRef         = useRef(null);

  useEffect(() => {
    function handleOutside(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) setOpen(false);
    }
    if (open) document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  return (
    <div className="relative" ref={menuRef}>
      <button
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="true"
        aria-expanded={open}
        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-purple-400 focus:ring-offset-1 ${open ? "bg-purple-50 border-purple-200 text-purple-700" : "bg-white border-gray-200 text-gray-500 hover:border-purple-200 hover:text-purple-600 hover:bg-purple-50"}`}
      >
        <ZapIcon />
        Quick Actions
        <ChevronIcon open={open} />
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-60 z-50 bg-white rounded-2xl border border-gray-100 shadow-xl shadow-gray-100/80 overflow-hidden">
          <div className="px-4 pt-3 pb-1.5">
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Actions</p>
          </div>

          {/* Contact Representative */}
          <button
            onClick={() => { onContactRep(); setOpen(false); }}
            className="w-full flex items-center gap-3 px-4 py-2.5 text-left text-sm text-gray-700 font-medium hover:bg-purple-50 hover:text-purple-700 transition-colors duration-100"
          >
            <span className="w-7 h-7 rounded-xl bg-purple-100 flex items-center justify-center shrink-0">
              <HeadsetIcon className="text-purple-600" />
            </span>
            <div>
              <p className="leading-tight">Contact a representative</p>
              <p className="text-[10px] text-gray-400 font-normal leading-tight mt-0.5">~30 min wait · human support</p>
            </div>
          </button>

          {/* Divider */}
          <div className="mx-4 my-1.5 border-t border-gray-100" />

          {/* State inspector toggle */}
          <button
            onClick={() => { onToggleInspector(); setOpen(false); }}
            className={`w-full flex items-center gap-3 px-4 py-2.5 mb-1 text-left text-sm font-medium transition-colors duration-100 ${inspectorActive ? "text-amber-700 bg-amber-50 hover:bg-amber-100" : "text-gray-400 hover:bg-gray-50 hover:text-gray-600"}`}
          >
            <span className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${inspectorActive ? "bg-amber-100" : "bg-gray-100"}`}>
              <BugIcon className={inspectorActive ? "text-amber-600" : "text-gray-400"} />
            </span>
            <p className="leading-tight">{inspectorActive ? "Hide" : "Show"} state inspector</p>
          </button>
        </div>
      )}
    </div>
  );
}

// ── ChatView ──────────────────────────────────────────────────────────────────

export default function ChatView({ initialState, onStateUpdate }) {
  const [messages, setMessages]     = useState([{ role: "agent", text: OPENING_MESSAGE }]);
  const [input, setInput]           = useState("");
  const [loading, setLoading]       = useState(false);
  const [agentState, setAgentState] = useState(initialState);
  const [showInspector, setShowInspector] = useState(false);

  // WOW card
  const [wowMessageIndex, setWowMessageIndex] = useState(null);
  const [wowPayload, setWowPayload]           = useState(null);

  // QuickPicks
  const [activeQuestion, setActiveQuestion]                 = useState(null);
  const [quickPicksMessageIndex, setQuickPicksMessageIndex] = useState(null);

  // PlanCard
  const [planPayload, setPlanPayload]           = useState(null);
  const [planMessageIndex, setPlanMessageIndex] = useState(null);

  // LoadingSteps
  const [buildingStages, setBuildingStages]             = useState([]);
  const [buildingDone, setBuildingDone]                 = useState(false);
  const [buildingBoardUrl, setBuildingBoardUrl]         = useState(null);
  const [buildingBoardName, setBuildingBoardName]       = useState(null);
  const [buildingAutomations, setBuildingAutomations]   = useState([]);
  const [buildingMessageIndex, setBuildingMessageIndex] = useState(null);

  // Board link
  const [boardLinkPayload, setBoardLinkPayload]           = useState(null);
  const [boardLinkMessageIndex, setBoardLinkMessageIndex] = useState(null);

  // Refinement / CTA / unlock
  const [showRefinementBar, setShowRefinementBar] = useState(false);
  const [showCtaScreen, setShowCtaScreen]         = useState(false);
  const [isUnlocked, setIsUnlocked]               = useState(false);

  const [ctaPricing, setCtaPricing]               = useState(null);

  const [showRating, setShowRating]   = useState(false);
  const [supportSent, setSupportSent] = useState(false);

  // Scroll control
  const bottomRef          = useRef(null);
  const scrollContainerRef = useRef(null);
  const [userScrolledUp, setUserScrolledUp] = useState(false);

  function handleScroll() {
    const el = scrollContainerRef.current;
    if (!el) return;
    setUserScrolledUp(el.scrollHeight - el.scrollTop - el.clientHeight > 80);
  }

  useEffect(() => {
    if (!userScrolledUp) bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, loading, buildingStages.length, showRefinementBar, userScrolledUp]);

  useEffect(() => {
    if (showCtaScreen) setTimeout(() => setShowRating(true), 1200);
  }, [showCtaScreen]);

  // ── Core API call ─────────────────────────────────────────────────────────

  async function callStep(userMessage, silent = false, stateOverride = null) {
    if (!silent) setMessages((prev) => [...prev, { role: "user", text: userMessage }]);
    setLoading(true);
    setActiveQuestion(null);
    setQuickPicksMessageIndex(null);
    const stateToSend = stateOverride || agentState;
    try {
      const res = await fetch("http://localhost:8000/agent/step", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ state: stateToSend, user_message: userMessage }),
      });
      if (!res.ok) throw new Error(`Server error: ${res.status}`);
      const data = await res.json();
      setAgentState(data.state);
      onStateUpdate?.(data.state);
      handleUIAction(data.agent_message, data.ui_action, data.state);
      return data;
    } catch {
      setMessages((prev) => [...prev, { role: "agent", text: "Something went wrong. Please check the backend is running." }]);
    } finally {
      setLoading(false);
    }
  }

  // ── UI action dispatcher ──────────────────────────────────────────────────

  function handleUIAction(agent_message, ui_action, updatedState) {
    if (ui_action?.type === "show_wow_card") {
      setWowPayload(ui_action.payload);
      setMessages((prev) => { const idx = prev.length; setWowMessageIndex(idx); return [...prev, { role: "agent", text: agent_message, isWow: true }]; });
    } else if (ui_action?.type === "ask_question") {
      setMessages((prev) => { const idx = prev.length; setActiveQuestion(ui_action.payload); setQuickPicksMessageIndex(idx); return [...prev, { role: "agent", text: agent_message, hasQuickPicks: true }]; });
    } else if (ui_action?.type === "show_plan_card") {
      setPlanPayload(ui_action.payload);
      setMessages((prev) => { const idx = prev.length; setPlanMessageIndex(idx); return [...prev, { role: "agent", text: agent_message, hasPlanCard: true }]; });
    } else if (ui_action?.type === "show_board_link") {
      setBoardLinkPayload(ui_action.payload);
      // isExplanation=true enables the TTS speaker button on this message
      setMessages((prev) => { const idx = prev.length; setBoardLinkMessageIndex(idx); return [...prev, { role: "agent", text: agent_message, isExplanation: true, hasBoardLink: true }]; });
      setShowRefinementBar(true);
    } else if (ui_action?.type === "refinement_done") {
      setMessages((prev) => [...prev, { role: "agent", text: agent_message }]);
    } else if (ui_action?.type === "show_cta") {

      if (ui_action.payload?.pricing) setCtaPricing(ui_action.payload.pricing);
      if (!isUnlocked) { setShowRefinementBar(false); setShowCtaScreen(true); }
      setMessages((prev) => [...prev, { role: "agent", text: agent_message }]);
    } else {
      setMessages((prev) => [...prev, { role: "agent", text: agent_message }]);
    }
  }

  // ── sendMessage ───────────────────────────────────────────────────────────

  async function sendMessage() {
    const text = input.trim();
    if (!text || loading) return;
    setInput("");
    const data = await callStep(text);
    if (data?.state?.session?.current_step === "enrichment") setTimeout(() => triggerEnrichment(data.state), 800);
    if (data?.state?.session?.current_step === "plan") setTimeout(() => triggerPlanGeneration(data.state), 600);
  }

  // ── Enrichment ────────────────────────────────────────────────────────────

  async function triggerEnrichment(stateOverride) {
    setLoading(true);
    try {
      const res = await fetch("http://localhost:8000/agent/step", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ state: stateOverride || agentState, user_message: "enrich" }) });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setAgentState(data.state); onStateUpdate?.(data.state);
      handleUIAction(data.agent_message, data.ui_action, data.state);
    } catch { setMessages((prev) => [...prev, { role: "agent", text: "Something went wrong during enrichment." }]); }
    finally { setLoading(false); }
  }

  // ── Plan generation ───────────────────────────────────────────────────────

  async function triggerPlanGeneration(stateOverride) {
    setLoading(true);
    try {
      const res = await fetch("http://localhost:8000/agent/step", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ state: stateOverride || agentState, user_message: "" }) });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setAgentState(data.state); onStateUpdate?.(data.state);
      handleUIAction(data.agent_message, data.ui_action, data.state);
    } catch { setMessages((prev) => [...prev, { role: "agent", text: "Something went wrong generating the plan." }]); }
    finally { setLoading(false); }
  }

  // ── Board building ────────────────────────────────────────────────────────

  async function triggerBoardBuilding(stateOverride) {
    const currentState = stateOverride || agentState;
    const boardName    = currentState?.plan?.board_name || "your board";

    setMessages((prev) => {
      const idx = prev.length;
      setBuildingMessageIndex(idx); setBuildingBoardName(boardName);
      setBuildingStages([]); setBuildingDone(false); setBuildingBoardUrl(null); setBuildingAutomations([]);
      return [...prev, { role: "agent", text: "", hasBuildingSteps: true }];
    });
    setLoading(true);

    try {
      const res = await fetch("http://localhost:8000/agent/build", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ state: currentState, user_message: "" }) });
      if (!res.ok) throw new Error(`Build endpoint error: ${res.status}`);
      const reader  = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer    = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          try {
            const event   = JSON.parse(trimmed);
            const uiType  = event.ui_action?.type;
            const payload = event.ui_action?.payload ?? {};
            if (uiType === "loading_step") {
              setBuildingStages(payload.stages_so_far ?? []);
              setAgentState(event.state); onStateUpdate?.(event.state);
            } else if (uiType === "show_board_result") {
              setBuildingStages(payload.stages ?? []); setBuildingDone(true);
              setBuildingBoardUrl(payload.board_url ?? null);
              setBuildingBoardName(payload.board_name ?? boardName);
              setBuildingAutomations(payload.automations ?? []);
              setAgentState(event.state); onStateUpdate?.(event.state);
              setMessages((prev) => [...prev, { role: "agent", text: event.agent_message }]);
              setTimeout(() => triggerExplanation(event.state), 800);
            } else if (uiType === "noop" && event.agent_message) {
              setMessages((prev) => [...prev, { role: "agent", text: event.agent_message }]);
              setAgentState(event.state); onStateUpdate?.(event.state);
            }
          } catch { /* malformed JSON — skip */ }
        }
      }
    } catch { setMessages((prev) => [...prev, { role: "agent", text: "Something went wrong while building the board. Please check the backend." }]); }
    finally { setLoading(false); }
  }

  // ── Explanation ───────────────────────────────────────────────────────────

  async function triggerExplanation(stateOverride) {
    setLoading(true);
    try {
      const res = await fetch("http://localhost:8000/agent/step", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ state: stateOverride || agentState, user_message: "" }) });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setAgentState(data.state); onStateUpdate?.(data.state);
      handleUIAction(data.agent_message, data.ui_action, data.state);
    } catch { setMessages((prev) => [...prev, { role: "agent", text: "Something went wrong generating the board explanation." }]); }
    finally { setLoading(false); }
  }

  // ── Refinement ────────────────────────────────────────────────────────────

  async function handleRefinementSubmit(message) {
    setMessages((prev) => [...prev, { role: "user", text: message }]);
    setLoading(true);
    try {
      const stateToSend = { ...agentState, session: { ...(agentState?.session ?? {}), is_unlocked: isUnlocked, ...(isUnlocked ? { current_step: "refinement" } : {}) } };
      const res = await fetch("http://localhost:8000/agent/step", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ state: stateToSend, user_message: message }) });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setAgentState(data.state); onStateUpdate?.(data.state);
      handleUIAction(data.agent_message, data.ui_action, data.state);
      if (data.state?.session?.current_step === "plan") setShowRefinementBar(false);
    } catch { setMessages((prev) => [...prev, { role: "agent", text: "Something went wrong applying that change. Please try again." }]); }
    finally { setLoading(false); }
  }

  function handleRefinementDone() {
    setShowRefinementBar(false);
    setShowCtaScreen(true);
    setMessages((prev) => [...prev, { role: "agent", text: "Your workspace is all set! Here's a summary of everything we built together. 🚀" }]);
  }

  // ── Unlock ────────────────────────────────────────────────────────────────

  function handleUnlock() {
    const unlockedState = { ...agentState, session: { ...(agentState?.session ?? {}), is_unlocked: true, current_step: "refinement" } };
    setIsUnlocked(true); setAgentState(unlockedState); onStateUpdate?.(unlockedState);
    setShowCtaScreen(false); setShowRefinementBar(true);
    setMessages((prev) => [...prev, { role: "agent", text: "🔓 Unlimited edits unlocked! What else would you like to change?" }]);
  }

  // ── Start Over ────────────────────────────────────────────────────────────

  function handleStartOver() {
    setMessages([{ role: "agent", text: OPENING_MESSAGE }]);
    setInput(""); setLoading(false);
    setWowMessageIndex(null); setWowPayload(null);
    setActiveQuestion(null); setQuickPicksMessageIndex(null);
    setPlanPayload(null); setPlanMessageIndex(null);
    setBuildingStages([]); setBuildingDone(false); setBuildingBoardUrl(null);
    setBuildingBoardName(null); setBuildingAutomations([]); setBuildingMessageIndex(null);
    setBoardLinkPayload(null); setBoardLinkMessageIndex(null);
    setShowRefinementBar(false); setShowCtaScreen(false); setIsUnlocked(false);
    setCtaPricing(null);
    setShowRating(false); setSupportSent(false); setUserScrolledUp(false);
    const freshState = buildResetState(agentState);
    setAgentState(freshState); onStateUpdate?.(freshState);
  }

  // ── WOW card handlers ─────────────────────────────────────────────────────

  async function handleWowConfirm() {
    setWowPayload(null); setWowMessageIndex(null);
    setMessages((prev) => [...prev, { role: "user", text: "Yes, that's us ✓" }]);
    const data = await callStep("confirmed", true);
    if (data?.state?.session?.current_step === "plan") setTimeout(() => triggerPlanGeneration(data.state), 600);
  }

  async function handleWowEdit(corrections) {
    setWowPayload(null); setWowMessageIndex(null);
    setMessages((prev) => [...prev, { role: "user", text: `Updated: ${corrections.industry} · ${corrections.business_type} · ${corrections.size_hint}` }]);
    const data = await callStep(JSON.stringify(corrections), true);
    if (data?.state?.session?.current_step === "plan") setTimeout(() => triggerPlanGeneration(data.state), 600);
  }

  // ── QuickPicks handler ────────────────────────────────────────────────────

  async function handleQuickPick(value) {
    setMessages((prev) => [...prev, { role: "user", text: value }]);
    setLoading(true); setActiveQuestion(null); setQuickPicksMessageIndex(null);
    try {
      const res = await fetch("http://localhost:8000/agent/step", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ state: agentState, user_message: value }) });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setAgentState(data.state); onStateUpdate?.(data.state);
      handleUIAction(data.agent_message, data.ui_action, data.state);
      if (data?.state?.session?.current_step === "plan") setTimeout(() => triggerPlanGeneration(data.state), 600);
    } catch { setMessages((prev) => [...prev, { role: "agent", text: "Something went wrong. Please check the backend." }]); }
    finally { setLoading(false); }
  }

  // ── PlanCard handlers ─────────────────────────────────────────────────────

  async function handlePlanApprove() {
    setPlanPayload(null); setPlanMessageIndex(null);
    setMessages((prev) => [...prev, { role: "user", text: "Looks good — build it! 🚀" }]);
    const data = await callStep("approved", true);
    if (data?.state?.session?.current_step === "building") setTimeout(() => triggerBoardBuilding(data.state), 400);
  }

  async function handlePlanAdjust(feedbackText) {
    setPlanPayload(null); setPlanMessageIndex(null);
    setMessages((prev) => [...prev, { role: "user", text: feedbackText }]);
    await callStep(feedbackText, true);
  }

  // ── Support contact ───────────────────────────────────────────────────────

  function handleContactSupport() {
    if (supportSent) return;
    setSupportSent(true);

    // First message: confirm the request immediately
    setMessages((prev) => [
      ...prev,
      { role: "user",  text: "I'd like to speak with a representative." },
      {
        role:  "agent",
        text:  "✅ Got it! I've flagged your request and a monday.com expert will be with you in about **30 minutes**. You'll receive a notification as soon as they join.",
      },
    ]);

    // Second message: proactive momentum-keeper — Noa keeps the session alive
    setTimeout(() => {
      setMessages((prev) => [
        ...prev,
        {
          role: "agent",
          text: "In the meantime, let's keep the momentum going so everything is ready for them when they arrive! 🙌 We can keep polishing your board, tweak the plan, or tackle whatever's on your mind. What would you like to work on?",
        },
      ]);
    }, 1200);
  }

  // ── Keyboard ──────────────────────────────────────────────────────────────

  function handleKeyDown(e) {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  }

  // ── Input visibility ──────────────────────────────────────────────────────

  const currentStep  = agentState?.session?.current_step;
  const isDiscovery  = currentStep?.startsWith("discovery_");
  const isPlan       = currentStep === "plan" || currentStep === "plan_adjustment";
  const isBuilding   = currentStep === "building" || currentStep === "explanation";
  const isRefinement = currentStep === "refinement";
  const showBottomInput = (!isDiscovery || !activeQuestion) && !isPlan && !isBuilding && !isRefinement && !showCtaScreen;

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col h-full bg-white">

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="px-5 py-3 border-b border-gray-100 flex items-center gap-3 shrink-0 bg-white shadow-sm">
        <AgentAvatar size="lg" />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-gray-800 leading-none truncate">{AGENT_NAME}</p>
          <p className="text-xs text-gray-400 mt-0.5">{AGENT_TITLE} · <span className="text-green-500">● online</span></p>
        </div>
        <div className="ml-auto">
          <QuickActionsMenu
            onContactRep={handleContactSupport}
            onToggleInspector={() => setShowInspector((v) => !v)}
            inspectorActive={showInspector}
          />
        </div>
      </div>

      {/* ── Content area ─────────────────────────────────────────────────────── */}
      <div className="flex flex-1 overflow-hidden">

        {/* Messages */}
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className="flex-1 overflow-y-auto px-6 py-6 flex flex-col gap-4"
        >
          {messages.map((msg, i) => (
            <React.Fragment key={i}>
              {msg.hasBuildingSteps && i === buildingMessageIndex ? (
                <LoadingSteps stages={buildingStages} boardUrl={buildingBoardUrl} boardName={buildingBoardName} automations={buildingAutomations} done={buildingDone} />
              ) : (
                <MessageBubble
                  role={msg.role} text={msg.text}
                  wowPayload={msg.isWow && i === wowMessageIndex ? wowPayload : null}
                  onWowConfirm={handleWowConfirm} onWowEdit={handleWowEdit}
                  showSpeaker={msg.isExplanation === true}
                />
              )}
              {msg.hasQuickPicks && i === quickPicksMessageIndex && activeQuestion && (
                <QuickPicks options={activeQuestion.options || []} freeText={activeQuestion.free_text !== false} onSubmit={handleQuickPick} disabled={loading} />
              )}
              {msg.hasPlanCard && i === planMessageIndex && planPayload && (
                <PlanCard payload={planPayload} onApprove={handlePlanApprove} onAdjust={handlePlanAdjust} disabled={loading} />
              )}
              {msg.hasBoardLink && i === boardLinkMessageIndex && boardLinkPayload && (
                <OpenBoardButton boardUrl={boardLinkPayload.board_url} boardName={boardLinkPayload.board_name} />
              )}
            </React.Fragment>
          ))}

          {/* RefinementBar */}
          {showRefinementBar && !showCtaScreen && (
            <RefinementBar onSubmit={handleRefinementSubmit} onDone={handleRefinementDone} disabled={loading} />
          )}

          {/* CTA screen — visually separated */}
          {showCtaScreen && (
            <div className="mt-10 pt-8 border-t-2 border-dashed border-gray-200">
              <div className="flex items-center gap-2 mb-6 px-1">
                <div className="flex-1 h-px bg-gray-100" />
                <span className="text-xs font-semibold text-gray-300 uppercase tracking-widest px-2 whitespace-nowrap">
                  Session complete
                </span>
                <div className="flex-1 h-px bg-gray-100" />
              </div>
              <CtaScreen
                state={agentState}
                isUnlocked={isUnlocked}
                onUnlock={handleUnlock}
                onStartOver={handleStartOver}
                ctaPricing={ctaPricing}
              />
            </div>
          )}

          {/* Star rating */}
          {showRating && (
            <StarRating onRate={(val) => console.log("User rated:", val)} />
          )}

          {/* Loading dots */}
          {loading && buildingStages.length === 0 && (
            <div className="flex justify-start items-start">
              <AgentAvatar />
              <div className="ml-2 bg-gray-100 text-gray-400 px-4 py-3 rounded-2xl rounded-tl-sm text-sm">
                <span className="inline-flex gap-1">
                  <span className="animate-bounce" style={{ animationDelay: "0ms" }}>·</span>
                  <span className="animate-bounce" style={{ animationDelay: "150ms" }}>·</span>
                  <span className="animate-bounce" style={{ animationDelay: "300ms" }}>·</span>
                </span>
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* State Inspector (hidden by default) */}
        {showInspector && (
          <aside className="w-72 border-l border-amber-100 p-4 overflow-y-auto shrink-0 bg-amber-50">
            <p className="text-xs font-mono text-amber-500 uppercase tracking-widest mb-3">State inspector</p>
            <pre className="text-xs text-amber-700 whitespace-pre-wrap leading-relaxed">
              {JSON.stringify(agentState, null, 2)}
            </pre>
          </aside>
        )}
      </div>

      {/* Bottom text input */}
      {showBottomInput && (
        <div className="px-6 py-4 border-t border-gray-100 shrink-0">
          <div className="flex gap-3 items-end">
            <textarea
              className="flex-1 resize-none rounded-2xl border border-gray-200 px-4 py-3 text-sm text-gray-800 placeholder-gray-300 focus:outline-none focus:ring-2 focus:ring-purple-400 focus:border-transparent transition-all duration-150 max-h-32 leading-relaxed"
              rows={1}
              placeholder="Type a message…"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
            />
            <button
              onClick={sendMessage}
              disabled={!input.trim() || loading}
              className="px-5 py-3 rounded-2xl bg-purple-600 hover:bg-purple-700 disabled:bg-gray-100 disabled:text-gray-300 text-white text-sm font-semibold transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:ring-offset-2 shrink-0"
            >
              Send
            </button>
          </div>
          <p className="text-xs text-gray-300 mt-2 ml-1">Enter to send · Shift+Enter for newline</p>
        </div>
      )}
    </div>
  );
}

// ── Icons ─────────────────────────────────────────────────────────────────────

function SpeakerIcon() {
  return <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" /><path d="M19.07 4.93a10 10 0 010 14.14" strokeLinecap="round" /><path d="M15.54 8.46a5 5 0 010 7.07" strokeLinecap="round" /></svg>;
}
function StopIcon() {
  return <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="1" /></svg>;
}
function ExternalIcon() {
  return <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" /></svg>;
}
function BugIcon({ className = "" }) {
  return <svg className={`w-3.5 h-3.5 ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M8 12h8M8 8h8M8 16h8M5 20h14a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>;
}
function HeadsetIcon({ className = "" }) {
  return <svg className={`w-3.5 h-3.5 ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3 18v-6a9 9 0 0118 0v6" /><path strokeLinecap="round" strokeLinejoin="round" d="M21 19a2 2 0 01-2 2h-1a2 2 0 01-2-2v-3a2 2 0 012-2h3zM3 19a2 2 0 002 2h1a2 2 0 002-2v-3a2 2 0 00-2-2H3z" /></svg>;
}
function ZapIcon() {
  return <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" strokeLinejoin="round" strokeLinecap="round" /></svg>;
}
function ChevronIcon({ open }) {
  return <svg className={`w-3 h-3 transition-transform duration-200 ${open ? "rotate-180" : ""}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" /></svg>;
}
