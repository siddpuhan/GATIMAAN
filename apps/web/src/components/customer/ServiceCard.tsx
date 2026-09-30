import React from 'react';
import { ServiceDTO } from '@gatimaan/shared';
import { formatWaitTime } from './WaitTimeDisplay.js';
import { Button } from '../ui/Button.js';
import { ArrowRight } from '@phosphor-icons/react';

interface ServiceCardProps {
  service: ServiceDTO;
  waitingCount?: number;
  estimatedWaitSeconds?: number | null;
  isIssuing: boolean;
  onIssueTicket: (serviceId: string) => void;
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

export function ServiceCard({
  service,
  waitingCount,
  estimatedWaitSeconds,
  isIssuing,
  onIssueTicket,
}: ServiceCardProps) {
  const meta = KNOWN_SERVICE_METADATA[service.code];
  const hindiTitle = meta?.hindi;
  const isQueueOpen = service.isActive;

  return (
    <div className="group flex flex-col justify-between rounded-2xl border border-[var(--line)] bg-[var(--surface-raised)] p-5 shadow-[var(--shadow-small)] transition duration-300 hover:-translate-y-1 hover:border-[var(--accent)] sm:p-6">
      <div>
        {/* Header: Prefix Identifier & Queue Availability */}
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="inline-flex items-center rounded-none bg-[var(--surface-muted)] px-2.5 py-1 font-mono text-[11px] font-medium tracking-wider text-[var(--ink)]">
            {service.prefix}
          </span>

          {isQueueOpen ? (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--positive)] bg-[var(--positive-soft)] px-2.5 py-0.5 rounded-full border border-[var(--line)]">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--positive)] animate-pulse" />
              Queue Open
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--ink-soft)] bg-[var(--surface-muted)] px-2.5 py-0.5 rounded-full border border-[var(--line)]">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--ink-soft)]" />
              Queue Closed
            </span>
          )}
        </div>

        {/* Primary English Title */}
        <h3 className="text-base font-semibold leading-snug text-[var(--ink)] transition-colors group-hover:text-[var(--accent)] sm:text-lg">
          {service.name}
        </h3>

        {/* Subtle Hindi Subtitle */}
        {hindiTitle && (
          <p className="mt-0.5 text-xs font-semibold tracking-wide text-[var(--ink-soft)]">
            {hindiTitle}
          </p>
        )}

        {/* Description: Clean text wrapping without awkward truncation */}
        <p className="mt-2.5 min-h-[38px] text-xs leading-relaxed text-[var(--ink-soft)]">
          {service.description || 'Public government service desk for digital token issuance.'}
        </p>
      </div>

      {/* Metrics & Action Footer */}
      <div className="mt-5 flex items-center justify-between gap-3 border-t border-[var(--line)] pt-3.5">
        <div className="space-y-0.5 min-w-0">
          {waitingCount !== undefined ? (
            waitingCount === 0 ? (
              <div className="text-xs font-medium text-[var(--positive)] flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--positive)]" />
                <span>No citizens waiting</span>
              </div>
            ) : (
              <div className="text-xs text-[var(--ink)]">
                <span className="font-medium text-[var(--ink)]">{waitingCount} waiting</span>
                <span className="text-[var(--ink-soft)] mx-1">•</span>
                <span className="text-[var(--ink-soft)] font-medium">
                  {estimatedWaitSeconds !== undefined && estimatedWaitSeconds !== null
                    ? `~${formatWaitTime(estimatedWaitSeconds)} wait`
                    : `~${waitingCount * (service.avgDurationMinutes || 15)}m wait`}
                </span>
              </div>
            )
          ) : (
            <div className="text-xs text-[var(--ink-soft)] font-medium">
              Est. {service.avgDurationMinutes} mins / citizen
            </div>
          )}
        </div>

        <Button
          variant="primary"
          size="sm"
          disabled={!isQueueOpen}
          isLoading={isIssuing}
          loadingText="Issuing..."
          onClick={() => onIssueTicket(service.id)}
          className="shrink-0 bg-[var(--accent)] px-4 text-[var(--accent-ink)] hover:bg-[var(--accent-strong)]"
        >
          <span>Get Token</span>
          <ArrowRight size={15} weight="bold" />
        </Button>
      </div>
    </div>
  );
}
