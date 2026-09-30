import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useLocation, Link } from 'react-router-dom';
import { TicketDTO, QueuePositionDTO, TicketUpdatedPayload } from '@gatimaan/shared';
import { TicketLiveCard } from '../components/customer/TicketLiveCard.js';
import { CancelTicketModal } from '../components/customer/CancelTicketModal.js';
import { YourTurnAlert } from '../components/customer/YourTurnAlert.js';
import { LoadingState, ErrorState, AlertBanner } from '../components/ui/FeedbackStates.js';
import { Badge } from '../components/ui/Badge.js';
import { ArrowLeft, ArrowRight, Broadcast, ClockCountdown, MapPin } from '@phosphor-icons/react';
import { useTicketSubscription } from '../hooks/useRealtime.js';
import { useSocketConnection, useOnSocketReconnect } from '../hooks/useSocketConnection.js';
import {
  setActiveTicketId,
  clearActiveTicketId,
  isActiveStatus,
} from '../lib/ticketStorage.js';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000';

export function TicketTrackingPage() {
  const { id: ticketId } = useParams<{ id: string }>();
  const location = useLocation();
  const initialTicket = (location.state as { initialTicket?: TicketDTO } | undefined)?.initialTicket;

  const [ticket, setTicket] = useState<TicketDTO | null>(
    initialTicket && initialTicket.id === ticketId ? initialTicket : null
  );
  const [positionData, setPositionData] = useState<QueuePositionDTO | null>(null);
  const [isLoading, setIsLoading] = useState(!initialTicket || initialTicket.id !== ticketId);
  const [error, setError] = useState<string | null>(null);

  const [showCancelModal, setShowCancelModal] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  // 1. Fetch Ticket details & Position
  const fetchTicketData = useCallback(async (id: string) => {
    try {
      setError(null);
      const [ticketRes, posRes] = await Promise.all([
        fetch(`${API_BASE}/api/tickets/${id}`),
        fetch(`${API_BASE}/api/tickets/${id}/position`),
      ]);

      if (!ticketRes.ok) {
        if (ticketRes.status === 404) {
          throw new Error('Token not found. Please check your Token ID.');
        }
        const data = await ticketRes.json().catch(() => ({}));
        throw new Error(data.message || 'Failed to load token details.');
      }

      const ticketData: TicketDTO = await ticketRes.json();
      setTicket(ticketData);

      // Manage local storage based on lifecycle state
      if (isActiveStatus(ticketData.status)) {
        setActiveTicketId(ticketData.id);
      } else {
        clearActiveTicketId();
      }

      if (posRes.ok) {
        const posData: QueuePositionDTO = await posRes.json();
        setPositionData(posData);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error fetching token');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (ticketId) {
      fetchTicketData(ticketId);
    }
  }, [ticketId, fetchTicketData]);

  // 2. Realtime Ticket Subscription via Socket.IO
  // Ensure subscription strictly uses the resolved database UUID (never raw token string like A001)
  const isUuidParam = ticketId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ticketId);
  const resolvedTicketId = ticket?.id || (isUuidParam ? ticketId : null);

  const handleRealtimeUpdate = useCallback(
    (payload: TicketUpdatedPayload) => {
      if (
        payload.ticket &&
        (payload.ticket.id === resolvedTicketId ||
          payload.ticket.id === ticket?.id ||
          payload.ticket.id === ticketId ||
          (ticketId && payload.ticket.ticketNumber.toUpperCase() === ticketId.toUpperCase()))
      ) {
        setTicket(payload.ticket);

        if (isActiveStatus(payload.ticket.status)) {
          setActiveTicketId(payload.ticket.id);
        } else {
          clearActiveTicketId();
        }

        // When ticket transitions out of WAITING (e.g. CALLED, SERVING, COMPLETED),
        // position is known to be 0 without requiring a server REST roundtrip.
        if (payload.ticket.status !== 'WAITING') {
          setPositionData((prev) =>
            prev
              ? {
                ...prev,
                status: payload.ticket.status,
                position: 0,
                aheadCount: 0,
                estimatedWaitSeconds: null,
              }
              : null
          );
        } else if (ticketId) {
          // Re-fetch position only when still waiting and queue state advances
          fetch(`${API_BASE}/api/tickets/${ticketId}/position`)
            .then((r) => (r.ok ? r.json() : null))
            .then((pos) => {
              if (pos) setPositionData(pos);
            })
            .catch(() => {
              // Ignore background fetch error
            });
        }
      }
    },
    [resolvedTicketId, ticket?.id, ticketId]
  );

  useTicketSubscription(resolvedTicketId, handleRealtimeUpdate);

  // 3. Socket Connection State & Reconnect Recovery (Phase 14)
  const { liveState, connected } = useSocketConnection();

  const handleSocketReconnect = useCallback(() => {
    if (ticketId) {
      void fetchTicketData(ticketId);
    }
  }, [ticketId, fetchTicketData]);

  useOnSocketReconnect(handleSocketReconnect);

  // 4. Cancel Ticket Handler
  const handleConfirmCancel = async () => {
    const targetId = ticket?.id || ticketId;
    if (!targetId) return;

    try {
      setIsCancelling(true);
      setCancelError(null);

      const res = await fetch(`${API_BASE}/api/tickets/${targetId}/cancel`, {
        method: 'POST',
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || 'Failed to cancel token');
      }

      const data = await res.json();
      setTicket(data.ticket);
      clearActiveTicketId();
      setShowCancelModal(false);
    } catch (err: unknown) {
      setCancelError(err instanceof Error ? err.message : 'Error cancelling token');
    } finally {
      setIsCancelling(false);
    }
  };

  if (isLoading) {
    return <LoadingState message="Loading live queue token..." />;
  }

  if (error || !ticket) {
    return (
      <ErrorState
        title="Token Not Found"
        message={error || 'The requested queue token could not be located. Please check the Token ID.'}
        onRetry={() => (ticketId ? fetchTicketData(ticketId) : undefined)}
      />
    );
  }

  return (
    <div className="mx-auto max-w-[1180px] space-y-7 py-3 sm:py-6">
      {/* Top Breadcrumb & Live Socket Status */}
      <div className="flex items-center justify-between gap-3 text-xs text-[var(--ink-soft)]">
        <Link
          to="/services"
          className="inline-flex items-center gap-2 font-medium text-[var(--ink-soft)] transition hover:text-[var(--accent)]"
        >
          <ArrowLeft size={16} weight="bold" />
          <span>Services Catalogue</span>
        </Link>

        <div className="flex items-center gap-2">
          {connected ? (
            <Badge variant="success" size="sm" dot pulse>
              Live Realtime Pass
            </Badge>
          ) : (
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface-muted)] px-2.5 py-1 text-xs font-medium text-[var(--warning)]">
              <span className="w-2 h-2 rounded-full bg-[var(--warning)] animate-pulse" />
              <span>{liveState === 'reconnecting' ? 'Reconnecting...' : 'Live updates paused'}</span>
            </div>
          )}
        </div>
      </div>

      {/* Cancellation Error Alert */}
      {cancelError && (
        <AlertBanner
          type="error"
          title="Cancellation Failed"
          message={cancelError}
          onClose={() => setCancelError(null)}
        />
      )}

      <div className="grid gap-8 lg:grid-cols-[0.7fr_1.3fr] lg:items-start">
        <aside className="lg:sticky lg:top-28">
          <p className="eyebrow"><Broadcast size={15} weight="fill" />Live queue pass</p>
          <h1 className="mt-4 max-w-[11ch] text-4xl font-medium tracking-[-0.045em] text-[var(--ink)] sm:text-5xl">Your place, in real time.</h1>
          <p className="mt-5 max-w-sm text-sm leading-relaxed text-[var(--ink-soft)]">Keep this page open. Your position and counter assignment update automatically.</p>

          <div className="mt-8 grid gap-3">
            <div className="flex items-center gap-3 rounded-xl bg-[var(--sky)] p-4 text-[var(--ink)]"><ClockCountdown size={21} weight="duotone" /><span className="text-xs font-medium">Wait estimate updates live</span></div>
            <div className="flex items-center gap-3 rounded-xl bg-[var(--accent-soft)] p-4 text-[var(--ink)]"><MapPin size={21} weight="duotone" /><span className="text-xs font-medium">Counter appears when assigned</span></div>
          </div>

          <div className="mt-8">
            <Link to="/" className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ink-soft)] transition hover:text-[var(--positive)]">Book another service <ArrowRight size={15} weight="bold" /></Link>
          </div>
        </aside>

        <TicketLiveCard ticket={ticket} positionData={positionData} onOpenCancelModal={() => setShowCancelModal(true)} />
      </div>

      {/* Confirmation Modal */}
      <CancelTicketModal
        isOpen={showCancelModal}
        ticketNumber={ticket.ticketNumber}
        isCancelling={isCancelling}
        onConfirm={handleConfirmCancel}
        onClose={() => setShowCancelModal(false)}
      />

      {/* Enhanced High-Priority Turn Alert Modal */}
      <YourTurnAlert ticket={ticket} />
    </div>
  );
}
