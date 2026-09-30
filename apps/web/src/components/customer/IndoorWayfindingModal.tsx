import React, { useState, useEffect, useRef } from 'react';
import { IndoorMapConfig } from '../../config/indoorMaps.js';

interface IndoorWayfindingModalProps {
  isOpen: boolean;
  onClose: () => void;
  mapConfig: IndoorMapConfig;
  ticketNumber?: string;
  serviceName?: string;
}

export function IndoorWayfindingModal({
  isOpen,
  onClose,
  mapConfig,
  ticketNumber,
  serviceName,
}: IndoorWayfindingModalProps) {
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [activeTab, setActiveTab] = useState<'map' | 'steps'>('map');
  const modalRef = useRef<HTMLDivElement>(null);

  // Reset zoom on open
  useEffect(() => {
    if (isOpen) {
      setZoomLevel(1);
      setActiveTab('map');
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isOpen]);

  // Keyboard accessibility: Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleZoomIn = () => setZoomLevel((prev) => Math.min(prev + 0.25, 2.5));
  const handleZoomOut = () => setZoomLevel((prev) => Math.max(prev - 0.25, 0.75));
  const handleZoomReset = () => setZoomLevel(1);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="wayfinding-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-xs animate-fadeIn"
    >
      <div
        ref={modalRef}
        className="bg-white w-full max-w-5xl h-[94vh] max-h-[900px] rounded-3xl shadow-2xl flex flex-col overflow-hidden border border-slate-200"
      >
        {/* Header Strip */}
        <header className="px-5 py-4 sm:px-6 bg-slate-900 text-white flex items-center justify-between border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center text-xl shrink-0">
              📍
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-400">
                  Indoor Navigation & Floor Wayfinding
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-300 bg-slate-800 px-2 py-0.5 rounded-full border border-slate-700">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Available offline
                </span>
              </div>
              <h2 id="wayfinding-modal-title" className="text-base sm:text-lg font-bold text-white truncate">
                How to Reach Your Counter
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close indoor navigation map"
            className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center text-lg font-bold transition cursor-pointer border border-slate-700 shrink-0 ml-2"
          >
            ✕
          </button>
        </header>

        {/* Destination & Meta Strip */}
        <div className="bg-slate-50 px-5 py-3 sm:px-6 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="space-y-0.5">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
              Destination Counter
            </span>
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="text-sm sm:text-base font-black text-slate-900">
                {mapConfig.destinationName}
              </span>
              <span className="text-xs font-semibold text-slate-600 bg-slate-200/80 px-2 py-0.5 rounded-md">
                {mapConfig.roomLocation}
              </span>
              {ticketNumber && (
                <span className="text-xs font-mono font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-md">
                  Token: {ticketNumber}
                </span>
              )}
            </div>
          </div>

          {/* View Toggle on Mobile/Tablet */}
          <div className="flex items-center gap-1 bg-slate-200/80 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setActiveTab('map')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                activeTab === 'map'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              🗺️ Floor Plan Map
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('steps')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                activeTab === 'steps'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              🪜 Step-by-Step Path
            </button>
          </div>
        </div>

        {/* Main Content Area */}
        <div className="flex-1 overflow-y-auto bg-slate-100 p-3 sm:p-5 flex flex-col min-h-0">
          {activeTab === 'map' ? (
            <div className="flex flex-col h-full space-y-3">
              {/* Interactive Map Canvas Container */}
              <div className="relative flex-1 bg-white rounded-2xl border border-slate-200 shadow-inner overflow-auto flex items-center justify-center min-h-[300px] sm:min-h-[420px] p-2 sm:p-4">
                {/* Floating Zoom Controls */}
                <div className="absolute top-3 right-3 z-10 flex items-center gap-1 bg-slate-900/90 backdrop-blur-xs text-white p-1 rounded-xl shadow-lg border border-slate-700">
                  <button
                    type="button"
                    onClick={handleZoomIn}
                    aria-label="Zoom in floor map"
                    title="Zoom in"
                    className="w-7 h-7 rounded-lg hover:bg-slate-700 flex items-center justify-center font-bold text-sm transition cursor-pointer"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    onClick={handleZoomOut}
                    aria-label="Zoom out floor map"
                    title="Zoom out"
                    className="w-7 h-7 rounded-lg hover:bg-slate-700 flex items-center justify-center font-bold text-sm transition cursor-pointer"
                  >
                    -
                  </button>
                  <button
                    type="button"
                    onClick={handleZoomReset}
                    aria-label="Reset zoom level"
                    title="Reset zoom"
                    className="px-2 h-7 rounded-lg hover:bg-slate-700 flex items-center justify-center font-mono text-[11px] font-bold transition cursor-pointer"
                  >
                    {Math.round(zoomLevel * 100)}%
                  </button>
                </div>

                {/* The Unmodified Map Asset */}
                <div
                  className="transition-transform duration-200 ease-out origin-center flex items-center justify-center max-w-full"
                  style={{ transform: `scale(${zoomLevel})` }}
                >
                  <img
                    src={mapConfig.mapImageUrl}
                    alt={`Indoor navigation floor plan for ${mapConfig.destinationName}`}
                    className="max-h-[62vh] w-auto object-contain rounded-lg select-none shadow-xs"
                    loading="eager"
                  />
                </div>
              </div>

              {/* Floor Transition & Route Indicator Strip */}
              <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  {/* Visual Route Pathway */}
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Route Flow
                    </span>
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 flex-wrap">
                      <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-800 px-2 py-0.5 rounded-md border border-emerald-200">
                        🟢 Main Gate
                      </span>
                      <span className="text-slate-400">→</span>
                      <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-800 px-2 py-0.5 rounded-md border border-slate-200">
                        ℹ️ Reception
                      </span>
                      <span className="text-slate-400">→</span>
                      <span className="inline-flex items-center gap-1 bg-amber-50 text-amber-900 px-2 py-0.5 rounded-md border border-amber-200">
                        🪜 Central Stairs
                      </span>
                      <span className="text-slate-400">→</span>
                      <span className="inline-flex items-center gap-1 bg-indigo-50 text-indigo-900 px-2 py-0.5 rounded-md border border-indigo-200">
                        🏢 First Floor
                      </span>
                      <span className="text-slate-400">→</span>
                      <span className="inline-flex items-center gap-1 bg-rose-50 text-rose-900 px-2 py-0.5 rounded-md border border-rose-200">
                        🔴 {mapConfig.destinationName}
                      </span>
                    </div>
                  </div>

                  {/* Legend */}
                  <div className="flex items-center gap-3 text-xs text-slate-600 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200 shrink-0">
                    <span className="inline-flex items-center gap-1 font-medium">
                      <span className="text-emerald-600 font-bold">🟢</span> Start
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium">
                      <span className="text-rose-600 font-bold">🔴</span> Destination
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium">
                      <span className="text-sky-600 font-bold">➡️</span> Path
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* Step-by-Step Direction Cards View */
            <div className="max-w-3xl mx-auto w-full space-y-3 py-2">
              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs mb-4">
                <h3 className="text-sm font-bold text-slate-900 mb-1">
                  Walking Directions to {mapConfig.destinationName}
                </h3>
                <p className="text-xs text-slate-600">
                  Follow these step-by-step instructions from the building entrance to reach your designated service desk.
                </p>
              </div>

              <div className="space-y-2.5">
                {mapConfig.steps.map((step) => (
                  <div
                    key={step.stepNumber}
                    className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs flex items-start gap-3.5"
                  >
                    <div className="w-8 h-8 rounded-full bg-slate-900 text-white flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                      {step.stepNumber}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                          <span>{step.icon}</span>
                          <span>{step.location}</span>
                        </h4>
                        <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider bg-slate-100 px-2 py-0.5 rounded-full">
                          {step.floor}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {step.instruction}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer Navigation Bar */}
        <footer className="px-5 py-3.5 sm:px-6 bg-white border-t border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <p className="text-xs text-slate-500 hidden sm:block">
            {serviceName ? `Directions for ${serviceName}` : 'Offline government office navigation'}
          </p>

          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition cursor-pointer shadow-xs focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
          >
            ← Back to Token Pass
          </button>
        </footer>
      </div>
    </div>
  );
}
