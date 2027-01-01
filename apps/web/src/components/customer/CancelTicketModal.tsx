import React, { useEffect } from 'react';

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
      aria-labelledby="cancel-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isCancelling) {
          onClose();
        }
      }}
      className="token-modal-overlay"
    >
      <div className="token-cancel-panel">
        <div className="token-cancel-copy">
          <h3 id="cancel-modal-title">Cancel queue token?</h3>
          <p>
            Are you sure you want to release token{' '}
            <strong>{ticketNumber}</strong>? You will lose your current position in the live queue.
          </p>
        </div>

        <div className="token-cancel-actions">
          <button
            type="button"
            disabled={isCancelling}
            onClick={onClose}
            className="token-modal-cancel"
          >
            Keep my place
          </button>

          <button
            type="button"
            disabled={isCancelling}
            onClick={onConfirm}
            className="token-modal-submit"
          >
            {isCancelling ? 'Cancelling…' : 'Cancel token'}
          </button>
        </div>
      </div>
    </div>
  );
}
