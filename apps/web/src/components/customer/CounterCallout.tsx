import React from 'react';
import { Badge } from '../ui/Badge.js';

interface CounterCalloutProps {
  counterNumber: number | null | undefined;
  counterName: string | null | undefined;
  status: string;
}

export function CounterCallout({
  counterNumber,
  counterName,
  status,
}: CounterCalloutProps) {
  if (status !== 'CALLED' && status !== 'SERVING') {
    return null;
  }

  const isCalled = status === 'CALLED';

  return (
    <div
      role="alert"
      className={`rounded-2xl p-5 border transition-all duration-300 ${
        isCalled
          ? 'bg-[var(--surface-muted)] border-[var(--line)] text-[var(--ink)] ring-2 ring-[var(--warning)]/20 shadow-xs'
          : 'bg-[var(--positive-soft)] border-[var(--line)] text-[var(--ink)] shadow-xs'
      }`}
    >
      <div className="flex items-start gap-4">
        <div
          className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 text-xl font-black font-mono ${
            isCalled ? 'bg-[var(--warning)] text-white shadow-xs' : 'bg-[var(--positive)] text-white shadow-xs'
          }`}
        >
          {counterNumber ? `#${counterNumber}` : '!'}
        </div>

        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex items-center gap-2">
            {isCalled ? (
              <Badge variant="warning" size="sm" dot pulse>
                YOUR TURN NOW
              </Badge>
            ) : (
              <Badge variant="success" size="sm" dot pulse>
                CURRENTLY SERVING
              </Badge>
            )}
          </div>

          <h3 className="text-lg font-semibold text-[var(--ink)]">
            {counterNumber ? `Proceed to Desk #${counterNumber}` : 'Proceed to Assigned Desk'}
          </h3>

          {counterName && (
            <p className="text-xs text-[var(--ink-soft)]">{counterName}</p>
          )}

          {isCalled && (
            <p className="text-xs text-[var(--ink-soft)] font-medium pt-1">
              Please walk over to Desk #{counterNumber || ''} and present your token number to the operator.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
