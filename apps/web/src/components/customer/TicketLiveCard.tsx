import React, { useState } from 'react';
import { TicketDTO, QueuePositionDTO, TicketStatus } from '@gatimaan/shared';
import { IndoorWayfindingModal } from './IndoorWayfindingModal.js';
import { getIndoorMapConfig } from '../../config/indoorMaps.js';

interface TicketLiveCardProps {
  ticket: TicketDTO;
  positionData: QueuePositionDTO | null;
  onOpenCancelModal: () => void;
}

const KNOWN_SERVICE_METADATA: Record<string, { hindi: string }> = {
  DOM: { hindi: 'स्थानीय निवासी प्रमाण पत्र' },
  INC: { hindi: 'आय प्रमाण पत्र' },
  CAST: { hindi: 'जाति प्रमाण पत्र' },
  EWS: { hindi: 'EWS आय एवं संपत्ति प्रमाण पत्र' },
  LAND: { hindi: 'भू-अभिलेख' },
  REV: { hindi: 'भू-अभिलेख एवं राजस्व' },
  BTH: { hindi: 'जन्म प्रमाण पत्र' },
  DTH: { hindi: 'मृत्यु प्रमाण पत्र' },
  SAM: { hindi: 'समग्र ID / ई-KYC' },
  AAD: { hindi: 'आधार नामांकन / अपडेट' },
  ADH: { hindi: 'आधार सेवा केंद्र' },
  ELEC: { hindi: 'बिजली बिल / उपयोगिता भुगतान' },
};

const STEPS = [
  { key: 'issued', label: 'Issued' },
  { key: 'waiting', label: 'Waiting' },
  { key: 'turn', label: 'Your turn' },
  { key: 'counter', label: 'At counter' },
] as const;

function formatWaitLabel(
  isWaiting: boolean,
  isCalled: boolean,
  isServing: boolean,
  aheadCount: number | null,
  estimatedWaitSeconds?: number | null
): string {
  if (isCalled || isServing) return 'Now';
  if (!isWaiting) return '—';
  if (aheadCount === 0 || (estimatedWaitSeconds !== undefined && estimatedWaitSeconds !== null && estimatedWaitSeconds <= 60)) {
    return "You're next";
  }
  if (estimatedWaitSeconds === null || estimatedWaitSeconds === undefined) {
    return 'Calculating';
  }
  const mins = Math.max(1, Math.round(estimatedWaitSeconds / 60));
  if (mins < 60) return `~${mins} min`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem ? `~${hrs}h ${rem}m` : `~${hrs}h`;
}

export function TicketLiveCard({
  ticket,
  positionData,
  onOpenCancelModal,
}: TicketLiveCardProps) {
  const isWaiting = ticket.status === TicketStatus.WAITING;
  const isCalled = ticket.status === TicketStatus.CALLED;
  const isServing = ticket.status === TicketStatus.SERVING;
  const isCompleted = ticket.status === TicketStatus.COMPLETED;
  const isNoShow = ticket.status === TicketStatus.NO_SHOW;
  const isCancelled = ticket.status === TicketStatus.CANCELLED;
  const isTerminal = isCompleted || isCancelled || isNoShow;

  const hindiTitle = ticket.service?.code
    ? KNOWN_SERVICE_METADATA[ticket.service.code]?.hindi
    : undefined;

  const formattedIssuedTime = ticket.issuedAt
    ? new Date(ticket.issuedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '--:--';

  const [showWayfinding, setShowWayfinding] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const indoorMap = getIndoorMapConfig(ticket.service, ticket.counter);
  const hasCounter = Boolean(ticket.counter?.counterNumber);

  // Active timeline step index: 0=Issued, 1=Waiting, 2=Your turn, 3=At counter
  const activeStep = isCompleted
    ? 4
    : isServing
      ? 3
      : isCalled
        ? 2
        : isWaiting
          ? 1
          : 0;

  const statusText = isWaiting
    ? 'Waiting'
    : isCalled
      ? 'Your turn'
      : isServing
        ? 'At counter'
        : isCompleted
          ? 'Completed'
          : isNoShow
            ? 'No-show'
            : 'Cancelled';

  const aheadCount = isWaiting && positionData ? positionData.aheadCount : null;
  const waitDisplay = formatWaitLabel(
    isWaiting,
    isCalled,
    isServing,
    aheadCount,
    positionData?.estimatedWaitSeconds
  );

  const counterDisplay = hasCounter
    ? `Counter ${ticket.counter?.counterNumber}`
    : isTerminal
      ? '—'
      : 'Assigned when called';

  const stateClass = isCalled
    ? 'is-called'
    : isServing
      ? 'is-serving'
      : isTerminal
        ? 'is-terminal'
        : 'is-waiting';

  return (
    <>
      <article className={`live-pass ${stateClass}`} aria-label={`Token ${ticket.ticketNumber}`}>
        {/* Top solid orange header (#121212 text) — turns grey on completed/cancelled/no-show */}
        <header className="live-pass-top">
          <div className="live-pass-top-row">
            <span className={`live-pass-status ${!isTerminal ? 'is-active' : ''}`}>
              <span className="live-pass-status-dot" aria-hidden="true" />
              <span>{statusText}</span>
            </span>
            <span className="live-pass-time">Issued {formattedIssuedTime}</span>
          </div>

          <div className="live-pass-service">
            <h1>{ticket.service?.name || 'Center Service'}</h1>
            {hindiTitle && <p lang="hi">{hindiTitle}</p>}
          </div>

          <strong className="live-pass-number">{ticket.ticketNumber}</strong>
        </header>

        {/* Real semicircular notches + perforated tear line */}
        <div className="live-pass-tear" aria-hidden="true">
          <span className="live-pass-notch live-pass-notch--left" />
          <span className="live-pass-perf" />
          <span className="live-pass-notch live-pass-notch--right" />
        </div>

        {/* Lower dark body (#1A1A1A; orange-bordered when called) */}
        <div className="live-pass-body">
          {/* Prominent counter banner when called or serving */}
          {(isCalled || isServing) && hasCounter && (
            <div className="live-pass-callout" role="alert">
              <span className="live-pass-callout-kicker">
                {isCalled ? 'Now calling' : 'Now serving'}
              </span>
              <strong>Go to Counter {ticket.counter?.counterNumber}</strong>
              {ticket.counter?.name && <p>{ticket.counter.name}</p>}
            </div>
          )}

          {/* 4-step progress: Issued, Waiting, Your turn, At counter */}
          <ol className="live-pass-steps" aria-label="Queue progress">
            {STEPS.map((step, idx) => {
              const isDone = isCompleted || idx < activeStep;
              const isCurrent = !isTerminal && idx === activeStep;
              const stepClass = isTerminal && !isCompleted
                ? 'is-future'
                : isDone
                  ? 'is-done'
                  : isCurrent
                    ? 'is-current'
                    : 'is-future';

              return (
                <li key={step.key} className={`live-pass-step ${stepClass}`}>
                  <span className="live-pass-step-track" aria-hidden="true">
                    <span className="live-pass-step-node">
                      {isDone && (
                        <svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M2.5 6.2L5 8.7L9.5 3.5" />
                        </svg>
                      )}
                    </span>
                  </span>
                  <span className="live-pass-step-label">{step.label}</span>
                </li>
              );
            })}
          </ol>

          {/* Three figures with thin dividers */}
          <div className="live-pass-stats">
            <div className="live-pass-stat">
              <span>People ahead</span>
              <strong>{isWaiting && aheadCount !== null ? aheadCount : isCalled || isServing ? 0 : '—'}</strong>
            </div>
            <div className="live-pass-stat-div" aria-hidden="true" />
            <div className="live-pass-stat">
              <span>Wait</span>
              <strong>{waitDisplay}</strong>
            </div>
            <div className="live-pass-stat-div" aria-hidden="true" />
            <div className="live-pass-stat">
              <span>Counter</span>
              <strong className={!hasCounter && !isTerminal ? 'is-muted' : undefined}>
                {counterDisplay}
              </strong>
            </div>
          </div>

          {/* Terminal explanation */}
          {isTerminal && (
            <div className="live-pass-terminal-note">
              {isCompleted && 'Your service is complete. Thank you for using GATIMAAN.'}
              {isCancelled && 'This token was cancelled. Book a new token whenever you need service.'}
              {isNoShow && 'This token was marked as a no-show. Generate a new token to rejoin the queue.'}
            </div>
          )}

          {/* Collapsed Token details row */}
          <div className="live-pass-details">
            <button
              type="button"
              className="live-pass-details-toggle"
              aria-expanded={detailsOpen}
              onClick={() => setDetailsOpen((prev) => !prev)}
            >
              <span>Token details</span>
              <svg
                className={detailsOpen ? 'is-open' : undefined}
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M6 9l6 6 6-6" />
              </svg>
            </button>
            {detailsOpen && (
              <div className="live-pass-details-grid">
                <div>
                  <span>Service code</span>
                  <strong>{ticket.service?.code || '---'}</strong>
                </div>
                <div>
                  <span>Priority</span>
                  <strong>Standard ({ticket.priority})</strong>
                </div>
                <div>
                  <span>Token ID</span>
                  <strong className="is-mono">{ticket.id.slice(0, 8)}…</strong>
                </div>
              </div>
            )}
          </div>

          {/* Actions: How to Reach Counter (whenever an indoor map exists) & quiet Cancel link */}
          {(indoorMap || isWaiting || isCalled) && (
            <div className="live-pass-actions">
              {indoorMap && (
                <button
                  type="button"
                  onClick={() => setShowWayfinding(true)}
                  className="live-pass-directions"
                  aria-label={`How to Reach Counter - View indoor floor map for ${indoorMap.destinationName}`}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z" />
                    <circle cx="12" cy="10" r="2.5" />
                  </svg>
                  <span>How to Reach Counter</span>
                </button>
              )}

              {(isWaiting || isCalled) && (
                <button
                  type="button"
                  onClick={onOpenCancelModal}
                  className="live-pass-cancel"
                >
                  Cancel token
                </button>
              )}
            </div>
          )}
        </div>
      </article>

      {/* Responsive Indoor Wayfinding Navigation Modal */}
      {indoorMap && (
        <IndoorWayfindingModal
          isOpen={showWayfinding}
          onClose={() => setShowWayfinding(false)}
          mapConfig={indoorMap}
          ticketNumber={ticket.ticketNumber}
          serviceName={ticket.service?.name}
        />
      )}
    </>
  );
}
