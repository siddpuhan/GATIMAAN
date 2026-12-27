import React, { useEffect, useState } from 'react';
import { TicketDTO } from '@gatimaan/shared';
import { Link } from 'react-router-dom';
import {
  speak,
  buildServiceCompletedAnnouncement,
} from '../../lib/voiceAnnouncement.js';

interface ServiceCompletedAlertProps {
  ticket: TicketDTO;
  onAcknowledge?: () => void;
}

/**
 * Enhanced "SERVICE COMPLETED" High-Priority Civic Alert.
 *
 * Appears when a citizen's ticket transitions to COMPLETED.
 * Provides:
 *  - Polished congratulatory modal overlay and civic appreciation
 *  - Natural speech synthesis voice announcement via native Web Speech API
 *  - Strict sessionStorage duplicate prevention against re-renders, socket reconnects & page refresh
 *  - Direct routing back to services catalog or home
 */
export function ServiceCompletedAlert({ ticket, onAcknowledge }: ServiceCompletedAlertProps) {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    // Only trigger for COMPLETED state
    if (ticket.status !== 'COMPLETED') {
      setIsOpen(false);
      return;
    }

    const alertKey = `gatimaan_completed_alert_${ticket.id}_${ticket.completedAt || 'completed'}`;
    const alreadyAlerted = sessionStorage.getItem(alertKey);

    if (!alreadyAlerted) {
      // Mark as alerted in sessionStorage to prevent duplicate voice on refresh or re-render
      sessionStorage.setItem(alertKey, 'true');
      setIsOpen(true);

      // Trigger completion voice: "Your service has been completed. Thank you for using GATIMAAN."
      const voiceText = buildServiceCompletedAnnouncement();
      void speak(voiceText);
    }
  }, [ticket.id, ticket.status, ticket.completedAt]);

  if (!isOpen || ticket.status !== 'COMPLETED') {
    return null;
  }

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
      aria-labelledby="completed-alert-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fade-in"
    >
      <div className="bg-[#0B1220] border-2 border-emerald-400 text-white rounded-2xl shadow-2xl max-w-md w-full p-6 sm:p-8 text-center space-y-6 relative overflow-hidden animate-scale-up">
        {/* Glowing civic pulse badge */}
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-xs sm:text-sm font-black tracking-wider uppercase">
          <span className="text-emerald-400 text-base">✅</span>
          <span id="completed-alert-title">SERVICE COMPLETED</span>
        </div>

        {/* Big Token & Service Display */}
        <div className="space-y-1.5">
          <p className="text-xs uppercase tracking-widest text-slate-400 font-semibold">
            Token Number
          </p>
          <p className="text-4xl sm:text-5xl font-black tracking-tight text-white font-mono">
            {ticket.ticketNumber}
          </p>
          <p className="text-sm text-slate-300 font-medium">
            {ticket.service?.name || 'Public Service'}
          </p>
        </div>

        {/* Civic Appreciation Box */}
        <div className="bg-emerald-950/60 border border-emerald-500/40 rounded-xl p-4 sm:p-5 space-y-1.5 shadow-inner">
          <p className="text-sm font-bold text-emerald-300">
            Your service has been completed.
          </p>
          <p className="text-xs text-slate-300 leading-relaxed">
            Thank you for visiting. Your request has been successfully processed at the counter.
          </p>
        </div>

        <p className="text-xs text-emerald-200/90 font-medium">
          Thank you for using GATIMAAN.
        </p>

        {/* Actions */}
        <div className="space-y-2.5 pt-1">
          <Link
            to="/services"
            onClick={handleDismiss}
            className="w-full py-3.5 px-6 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 text-sm sm:text-base cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <span>Book Another Service →</span>
          </Link>

          <button
            type="button"
            onClick={handleDismiss}
            className="w-full py-2.5 px-4 bg-slate-800 hover:bg-slate-700 active:bg-slate-900 text-slate-300 hover:text-white font-semibold rounded-xl text-xs sm:text-sm transition cursor-pointer border border-slate-700"
          >
            Close / ठीक है
          </button>
        </div>
      </div>
    </div>
  );
}
