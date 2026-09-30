import React, { useEffect } from 'react';
import { Button } from '../ui/Button.js';

interface CancelTicketModalProps {
  isOpen: boolean;
  ticketNumber: string;
  isCancelling: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function CancelTicketModal({
  isOpen,
  ticketNumber,
  isCancelling,
  onConfirm,
  onClose,
}: CancelTicketModalProps) {
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isCancelling) {
        onClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = originalOverflow;
    };
  }, [isOpen, isCancelling, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isCancelling) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--navy)]/60 p-4 backdrop-blur-2xs"
    >
      <div className="bg-[var(--surface-raised)] rounded-2xl border border-[var(--line)] max-w-sm w-full p-6 shadow-[var(--shadow)] space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-[var(--surface-muted)] text-[var(--danger)] flex items-center justify-center mx-auto text-xl font-semibold">
          !
        </div>

        <div className="text-center space-y-1">
          <h3 id="modal-title" className="text-base font-semibold text-[var(--ink)]">
            Cancel Queue Token?
          </h3>
          <p className="text-xs text-[var(--ink-soft)] leading-relaxed">
            Are you sure you want to release Token{' '}
            <strong className="font-mono text-[var(--ink)] font-semibold">{ticketNumber}</strong>?
            You will lose your current position in the live queue.
          </p>
        </div>

        <div className="flex gap-3 pt-2">
          <Button
            type="button"
            variant="secondary"
            size="md"
            fullWidth
            disabled={isCancelling}
            onClick={onClose}
          >
            Keep My Place
          </Button>

          <Button
            type="button"
            variant="destructive"
            size="md"
            fullWidth
            isLoading={isCancelling}
            loadingText="Cancelling..."
            onClick={onConfirm}
          >
            Confirm Cancel
          </Button>
        </div>
      </div>
    </div>
  );
}
