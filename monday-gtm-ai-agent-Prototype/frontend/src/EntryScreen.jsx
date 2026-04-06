import React from "react";

export default function EntryScreen({ onStart }) {
  return (
    <div className="min-h-screen bg-white flex flex-col items-center justify-center px-6">
      {/* Logo */}
      <div className="mb-12 flex items-center gap-2">
        <span className="text-2xl font-bold tracking-tight text-gray-900">
          monday
        </span>
        <span className="text-2xl font-bold tracking-tight text-purple-600">.ai</span>
      </div>

      {/* Hero text */}
      <div className="text-center max-w-lg mb-10">
        <h1 className="text-4xl font-bold text-gray-900 leading-tight mb-4">
          Meet your AI Sales Builder
        </h1>
        <p className="text-lg text-gray-500 leading-relaxed">
          Tell us what you need — we'll build it in 60 seconds.
        </p>
      </div>

      {/* CTA */}
      <button
        onClick={onStart}
        className="
          inline-flex items-center gap-2 px-8 py-4 rounded-2xl
          bg-purple-600 hover:bg-purple-700 active:bg-purple-800
          text-white font-semibold text-base
          shadow-lg shadow-purple-200
          transition-all duration-150
          focus:outline-none focus:ring-2 focus:ring-purple-500 focus:ring-offset-2
        "
      >
        Start building
        <span className="text-purple-200">→</span>
      </button>

      {/* Subtle footer hint */}
      <p className="mt-10 text-sm text-gray-300 font-mono tracking-wide">
        no credit card · no signup · just build
      </p>
    </div>
  );
}
