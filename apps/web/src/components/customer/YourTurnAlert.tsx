import React, { useEffect, useState } from 'react';
import { TicketDTO } from '@gatimaan/shared';
import { playYourTurnSound, triggerYourTurnVibration } from '../../lib/audioAlert.js';
import { ArrowRight } from '@phosphor-icons/react';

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
 *  - Strict sessionStorage duplicate prevention against re-renders & page refresh
 */
export function YourTurnAlert({ ticket, onAcknowledge }: YourTurnAlertProps) {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    // Only trigger for CALLED state
    if (ticket.status !== 'CALLED') {
      setIsOpen(false);
      return;
    }

    const alertKey = `gatimaan_turn_alert_${ticket.id}_${ticket.calledAt || 'called'}`;
    const alreadyAlerted = sessionStorage.getItem(alertKey);

    if (!alreadyAlerted) {
      // Mark as alerted in sessionStorage to prevent duplicate sound/vibration on refresh or re-render
      sessionStorage.setItem(alertKey, 'true');
      setIsOpen(true);

      // Trigger audio & tactile vibration
      void playYourTurnSound();
      triggerYourTurnVibration();
    }
  }, [ticket.id, ticket.status, ticket.calledAt]);

  if (!isOpen || ticket.status !== 'CALLED') {
    return null;
  }

  const counterDisplay = ticket.counter
    ? `Counter ${ticket.counter.counterNumber}`
    : 'Designated Service Counter';

  const handleDismiss = () => {
    setIsOpen(false);
    if (onAcknowledge) {
      onAcknowledge();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="turn-alert-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--navy)]/70 backdrop-blur-xs animate-fade-in"
    >
      <div className="bg-[var(--navy)] border border-[var(--accent)] text-white rounded-2xl shadow-[var(--shadow)] max-w-md w-full p-6 sm:p-8 text-center space-y-6 relative overflow-hidden animate-scale-up">
        {/* Glowing civic pulse badge */}
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[var(--accent)]/15 border border-[var(--accent)]/40 text-[var(--accent)] text-xs sm:text-sm font-semibold tracking-wider uppercase animate-pulse">
          <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent)]"></span>
          <span>YOUR TURN NOW</span>
        </div>

        {/* Big Token Display */}
        <div className="space-y-1">
          <p className="text-xs uppercase tracking-widest text-white/60 font-medium">
            Token Number
          </p>
          <p className="text-4xl sm:text-5xl font-semibold tracking-tight text-white font-mono">
            {ticket.ticketNumber}
          </p>
          <p className="text-xs text-white/70 font-medium">
            {ticket.service?.name || 'Assigned Service'}
          </p>
        </div>

        {/* Counter Direction Box */}
        <div className="bg-[var(--accent)]/10 border border-[var(--accent)]/40 rounded-xl p-5 space-y-1 shadow-inner">
          <p className="text-xs text-[var(--accent)] uppercase tracking-wider font-medium">
            Please Proceed Immediately To
          </p>
          <p className="text-3xl sm:text-4xl font-semibold text-[var(--accent)]">
            {counterDisplay}
          </p>
        </div>

        {/* Message */}
        <p className="text-xs sm:text-sm text-white/70 leading-relaxed">
          The desk officer is ready to serve you. Please have your verification documents ready.
        </p>

        {/* Acknowledge Action */}
        <button
          type="button"
          onClick={handleDismiss}
          className="w-full py-3.5 px-6 bg-[var(--accent)] hover:bg-[var(--accent-strong)] active:opacity-80 text-[var(--accent-ink)] font-semibold rounded-xl shadow-[var(--shadow-small)] transition-all transform active:scale-98 cursor-pointer text-sm sm:text-base focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        >
          <span className="inline-flex items-center gap-2">I&apos;m heading to the counter <ArrowRight size={17} weight="bold" /></span>
        </button>
      </div>
    </div>
  );
}
