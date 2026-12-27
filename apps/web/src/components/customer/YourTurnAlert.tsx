import React, { useEffect, useState } from 'react';
import { TicketDTO } from '@gatimaan/shared';
import { playYourTurnSound, triggerYourTurnVibration } from '../../lib/audioAlert.js';
import {
  speak,
  buildYourTurnAnnouncement,
} from '../../lib/voiceAnnouncement.js';
import { getIndoorMapConfig } from '../../config/indoorMaps.js';
import { IndoorWayfindingModal } from './IndoorWayfindingModal.js';

interface YourTurnAlertProps {
  ticket: TicketDTO;
  onAcknowledge?: () => void;
}

/**
 * Enhanced "YOUR TURN" High-Priority Civic Alert.
 *
 * Appears when a citizen's ticket transitions to CALLED.
 * Provides:
 *  - High-visibility modal overlay and active instruction
 *  - Short harmonic civic chime via Web Audio API
 *  - Tactile device vibration via Vibration API
 *  - Clear natural voice announcement via native Web Speech API
 *  - Integrated indoor wayfinding navigation route (if map exists)
 *  - Strict sessionStorage duplicate prevention against re-renders, socket reconnects & page refresh
 */
export function YourTurnAlert({ ticket, onAcknowledge }: YourTurnAlertProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isMapModalOpen, setIsMapModalOpen] = useState(false);

  useEffect(() => {
    // Only trigger for CALLED state
    if (ticket.status !== 'CALLED') {
      setIsOpen(false);
      return;
    }

    const alertKey = `gatimaan_turn_alert_${ticket.id}_${ticket.calledAt || 'called'}`;
    const alreadyAlerted = sessionStorage.getItem(alertKey);

    if (!alreadyAlerted) {
      // Mark as alerted in sessionStorage to prevent duplicate sound/vibration/voice on refresh or re-render
      sessionStorage.setItem(alertKey, 'true');
      setIsOpen(true);

      // 1. Trigger harmonic chime & tactile vibration
      void playYourTurnSound();
      triggerYourTurnVibration();

      // 2. Trigger voice announcement: "Your token A024 has been called. Please proceed to Counter 3, Revenue and Land Records."
      const counterLabel = ticket.counter
        ? `Counter ${ticket.counter.counterNumber}`
        : 'the designated counter';
      const serviceName = ticket.service?.name || undefined;
      const voiceText = buildYourTurnAnnouncement(ticket.ticketNumber, counterLabel, serviceName);

      // Speak with safe background execution (graceful fallback if blocked)
      void speak(voiceText);
    }
  }, [ticket.id, ticket.status, ticket.calledAt, ticket.ticketNumber, ticket.counter, ticket.service]);

  if (!isOpen || ticket.status !== 'CALLED') {
    return null;
  }

  const counterDisplay = ticket.counter
    ? `Counter ${ticket.counter.counterNumber}`
    : 'Designated Service Counter';

  const counterSubtext = ticket.counter?.name
    ? ticket.counter.name
    : ticket.service?.name || 'Public Service Counter';

  const mapConfig = getIndoorMapConfig(ticket.service, ticket.counter);

  const handleDismiss = () => {
    setIsOpen(false);
    if (onAcknowledge) {
      onAcknowledge();
    }
  };

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="turn-alert-title"
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fade-in"
      >
        <div className="bg-[#0B1220] border-2 border-emerald-500 text-white rounded-2xl shadow-2xl max-w-md w-full p-6 sm:p-8 text-center space-y-6 relative overflow-hidden animate-scale-up">
          {/* Glowing civic pulse badge */}
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-xs sm:text-sm font-black tracking-wider uppercase animate-pulse">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400"></span>
            <span id="turn-alert-title">YOUR TURN NOW</span>
          </div>

          {/* Big Token Display */}
          <div className="space-y-1">
            <p className="text-xs uppercase tracking-widest text-slate-400 font-semibold">
              Token Number
            </p>
            <p className="text-4xl sm:text-5xl font-black tracking-tight text-white font-mono">
              {ticket.ticketNumber}
            </p>
            <p className="text-xs text-slate-300 font-medium">
              {ticket.service?.name || 'Assigned Service'}
            </p>
          </div>

          {/* Counter Direction Box */}
          <div className="bg-emerald-950/70 border border-emerald-500/50 rounded-xl p-5 space-y-1 shadow-inner">
            <p className="text-xs text-emerald-300 uppercase tracking-wider font-bold">
              Please Proceed Immediately To
            </p>
            <p className="text-3xl sm:text-4xl font-extrabold text-emerald-400">
              {counterDisplay}
            </p>
            <p className="text-xs text-emerald-200/80 font-medium pt-0.5">
              {counterSubtext}
            </p>
          </div>

          {/* Message */}
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            The desk officer is ready to serve you. Please have your verification documents ready.
          </p>

          {/* Action Buttons */}
          <div className="space-y-2.5 pt-1">
            {mapConfig && (
              <button
                type="button"
                onClick={() => setIsMapModalOpen(true)}
                className="w-full py-3 px-5 bg-slate-800 hover:bg-slate-700 active:bg-slate-900 text-emerald-300 hover:text-emerald-200 font-bold rounded-xl border border-emerald-500/40 transition-all flex items-center justify-center gap-2 cursor-pointer text-xs sm:text-sm shadow-md"
              >
                <span>📍 How to Reach Counter (Indoor Map)</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleDismiss}
              className="w-full py-3.5 px-6 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold rounded-xl shadow-lg transition-all transform active:scale-98 cursor-pointer text-sm sm:text-base focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              I&apos;m Heading to the Counter →
            </button>
          </div>
        </div>
      </div>

      {/* Indoor Navigation Map Modal if requested */}
      {mapConfig && (
        <IndoorWayfindingModal
          isOpen={isMapModalOpen}
          onClose={() => setIsMapModalOpen(false)}
          mapConfig={mapConfig}
          ticketNumber={ticket.ticketNumber}
          serviceName={ticket.service?.name}
        />
      )}
    </>
  );
}
