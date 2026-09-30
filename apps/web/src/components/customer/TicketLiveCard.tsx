import React from 'react';
import { TicketDTO, QueuePositionDTO, TicketStatus } from '@gatimaan/shared';
import { QueueProgressTimeline } from './QueueProgressTimeline.js';
import { WaitTimeDisplay } from './WaitTimeDisplay.js';
import { CounterCallout } from './CounterCallout.js';
import { Badge } from '../ui/Badge.js';
import { Button } from '../ui/Button.js';
import { Check } from '@phosphor-icons/react';

interface TicketLiveCardProps {
  ticket: TicketDTO;
  positionData: QueuePositionDTO | null;
  onOpenCancelModal: () => void;
}

const KNOWN_SERVICE_METADATA: Record<string, { hindi: string; category: string }> = {
  DOM: { hindi: 'स्थानीय निवासी प्रमाण पत्र', category: 'Revenue / Tehsil Services' },
  INC: { hindi: 'आय प्रमाण पत्र', category: 'Revenue / Tehsil Services' },
  CAST: { hindi: 'जाति प्रमाण पत्र', category: 'Revenue / Tehsil Services' },
  EWS: { hindi: 'EWS आय एवं संपत्ति प्रमाण पत्र', category: 'Revenue / Tehsil Services' },
  LAND: { hindi: 'भू-अभिलेख', category: 'Revenue / Land Records' },
  REV: { hindi: 'भू-अभिलेख एवं राजस्व', category: 'Revenue / Land Records' },
  BTH: { hindi: 'जन्म प्रमाण पत्र', category: 'Municipal / Local Body Services' },
  DTH: { hindi: 'मृत्यु प्रमाण पत्र', category: 'Municipal / Local Body Services' },
  SAM: { hindi: 'समग्र ID / ई-KYC', category: 'Citizen Services' },
  AAD: { hindi: 'आधार नामांकन / अपडेट', category: 'Aadhaar / Citizen Services' },
  ADH: { hindi: 'आधार सेवा केंद्र', category: 'Aadhaar / Citizen Services' },
  ELEC: { hindi: 'बिजली बिल / उपयोगिता भुगतान', category: 'Utility Services' },
};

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

  const hindiTitle = ticket.service?.code ? KNOWN_SERVICE_METADATA[ticket.service.code]?.hindi : undefined;

  const formattedIssuedTime = ticket.issuedAt
    ? new Date(ticket.issuedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '--:--';

  return (
    <div className="mx-auto max-w-2xl overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface-raised)] shadow-[var(--shadow)] transition-all">
      {/* Tier 3 Focal Header: Dominant Token Hero Strip */}
      <div className="border-b border-white/10 bg-[var(--navy)] p-5 text-center text-white sm:p-8">
        <div className="flex items-center justify-between text-xs text-white/70 mb-2">
          <span className="font-medium tracking-[0.12em] uppercase text-[10px] text-white/60">
            MP Online Digital Token Pass
          </span>
          <span className="text-[11px] text-white/60">Issued at {formattedIssuedTime}</span>
        </div>

        <p className="text-sm text-white/90 font-medium">{ticket.service?.name || 'Center Service'}</p>
        {hindiTitle && (
          <p className="text-xs text-white/60 font-medium mt-0.5">{hindiTitle}</p>
        )}

        {/* Big Dominant Token Number Display */}
        <div className="mx-auto my-4 max-w-md rounded-2xl bg-white/6 py-5">
          <span className="block font-mono text-5xl font-semibold tracking-[0.12em] text-white sm:text-6xl">
            {ticket.ticketNumber}
          </span>
          <span className="text-[11px] text-white/60 font-mono mt-1 block uppercase">
            Prefix: {ticket.service?.prefix || '-'}
          </span>
        </div>

        {/* Live Semantic Status Badge */}
        <div className="pt-1">
          {isWaiting && (
            <Badge variant="navy" size="md" dot pulse className="bg-white/10 text-white border-white/15">
              In Live Waiting Queue
            </Badge>
          )}
          {isCalled && (
            <Badge variant="warning" size="md" dot pulse className="bg-[var(--warning)] text-white border-transparent font-semibold">
              SUMMONED TO DESK #{ticket.counter?.counterNumber || ''}
            </Badge>
          )}
          {isServing && (
            <Badge variant="success" size="md" dot pulse className="bg-[var(--positive)] text-white border-transparent font-semibold">
              Currently Serving at Desk #{ticket.counter?.counterNumber || ''}
            </Badge>
          )}
          {isCompleted && (
            <Badge variant="success" size="md">
              <Check size={14} weight="bold" /> Service Completed
            </Badge>
          )}
          {isNoShow && (
            <Badge variant="destructive" size="md">
              Skipped / No-Show
            </Badge>
          )}
          {isCancelled && (
            <Badge variant="neutral" size="md">
              Token Cancelled
            </Badge>
          )}
        </div>
      </div>

      {/* Main Body: Subordinate Information Tier */}
      <div className="space-y-6 p-5 sm:p-7">
        {/* Progress Timeline */}
        <QueueProgressTimeline status={ticket.status} />

        {/* Counter Summoning Alert Callout */}
        {(isCalled || isServing) && (
          <CounterCallout
            counterNumber={ticket.counter?.counterNumber}
            counterName={ticket.counter?.name}
            status={ticket.status}
          />
        )}

        {/* Subordinate Stat Trio: Position, Estimated Wait, Assigned Counter */}
        <div className="grid grid-cols-1 gap-2.5 rounded-2xl border border-[var(--line)] bg-[var(--surface-muted)] p-3.5 sm:grid-cols-3 sm:gap-3.5 sm:p-4">
          {/* Stat 1: Queue Position */}
          <div className="rounded-xl bg-[var(--surface-raised)] p-3 text-center">
            <span className="text-[10px] font-medium text-[var(--ink-soft)] block uppercase tracking-[0.12em]">
              Position
            </span>
            <span className="text-xl sm:text-2xl font-semibold font-mono text-[var(--ink)] block mt-0.5">
              {isWaiting && positionData ? `#${positionData.position}` : isCalled || isServing ? 'Next' : '-'}
            </span>
            <span className="text-[10px] text-[var(--ink-soft)] block mt-0.5">
              {isWaiting && positionData ? `${positionData.aheadCount} ahead` : 'Desk ready'}
            </span>
          </div>

          {/* Stat 2: Estimated Wait Time */}
          <div className="rounded-xl bg-[var(--surface-raised)] p-3 text-center">
            <span className="text-[10px] font-medium text-[var(--ink-soft)] block uppercase tracking-[0.12em]">
              Est. Wait
            </span>
            <span className="text-base sm:text-lg font-semibold text-[var(--ink)] block mt-1">
              {isWaiting ? (
                <WaitTimeDisplay
                  estimatedWaitSeconds={positionData?.estimatedWaitSeconds}
                  showIcon={false}
                />
              ) : (
                '0 min'
              )}
            </span>
            <span className="text-[10px] text-[var(--ink-soft)] block mt-0.5">
              ~{ticket.service?.avgDurationMinutes || 15}m / citizen
            </span>
          </div>

          {/* Stat 3: Assigned Counter */}
          <div className="rounded-xl bg-[var(--surface-raised)] p-3 text-center">
            <span className="text-[10px] font-medium text-[var(--ink-soft)] block uppercase tracking-[0.12em]">
              Desk
            </span>
            <span className="text-xl sm:text-2xl font-semibold font-mono text-[var(--ink)] block mt-0.5">
              {ticket.counter?.counterNumber ? `#${ticket.counter.counterNumber}` : 'Auto'}
            </span>
            <span className="text-[10px] text-[var(--ink-soft)] block mt-0.5">
              {ticket.counter?.name || 'Next available'}
            </span>
          </div>
        </div>

        {/* Terminal Status Explanations */}
        {isCompleted && (
          <div className="p-4 bg-[var(--positive-soft)] border border-[var(--line)] rounded-2xl text-center space-y-1">
            <div className="w-8 h-8 rounded-full bg-[var(--positive)] text-white flex items-center justify-center mx-auto text-base font-bold">
              <Check size={17} weight="bold" />
            </div>
            <h4 className="text-sm font-semibold text-[var(--positive)]">Service Completed Successfully</h4>
            <p className="text-xs text-[var(--positive)] leading-relaxed">
              Your service request at Desk #{ticket.counter?.counterNumber || '-'} has concluded. Thank you for using GATIMAAN!
            </p>
          </div>
        )}

        {isNoShow && (
          <div className="p-4 bg-[var(--surface-muted)] border border-[var(--line)] rounded-2xl text-center space-y-1">
            <h4 className="text-sm font-semibold text-[var(--warning)]">Token Marked as No-Show</h4>
            <p className="text-xs text-[var(--ink-soft)] leading-relaxed">
              This token was summoned to the counter but was not claimed. Please generate a new token to rejoin the queue.
            </p>
          </div>
        )}

        {isCancelled && (
          <div className="p-4 bg-[var(--surface-muted)] border border-[var(--line)] rounded-2xl text-center space-y-1">
            <h4 className="text-sm font-semibold text-[var(--ink)]">Token Cancelled</h4>
            <p className="text-xs text-[var(--ink-soft)] leading-relaxed">
              This digital pass was cancelled. If you still require service, please select a service and generate a new token.
            </p>
          </div>
        )}

        {/* Token Details Metadata */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface-muted)] p-3.5 text-xs text-[var(--ink-soft)]">
          <div>
            <span className="text-[var(--ink-soft)] block text-[10px] uppercase tracking-[0.1em] font-medium">Service Code</span>
            <span className="font-mono font-semibold text-[var(--ink)]">{ticket.service?.code || '---'}</span>
          </div>
          <div>
            <span className="text-[var(--ink-soft)] block text-[10px] uppercase tracking-[0.1em] font-medium">Priority</span>
            <span className="font-medium text-[var(--ink)]">Standard ({ticket.priority})</span>
          </div>
          <div>
            <span className="text-[var(--ink-soft)] block text-[10px] uppercase tracking-[0.1em] font-medium">Token ID</span>
            <span className="font-mono text-[var(--ink-soft)] text-[11px]">{ticket.id.slice(0, 8)}...</span>
          </div>
        </div>

        {/* Cancel Button if Waiting or Called */}
        {(isWaiting || isCalled) && (
          <div className="pt-1 text-center">
            <Button
              type="button"
              variant="destructive-outline"
              size="sm"
              onClick={onOpenCancelModal}
            >
              Cancel this token
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
