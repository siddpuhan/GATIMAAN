import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '@clerk/nextjs';
import {
  PredictionSummaryDTO,
  DemandLevel,
  PredictionUpdatedPayload,
  RecalculatePredictionResponseDTO,
} from '@gatimaan/shared';
import { usePredictionSubscription } from '../hooks/useRealtime.js';
import { useSocketConnection, useOnSocketReconnect } from '../hooks/useSocketConnection.js';
import { Button } from '../components/ui/Button.js';
import { Badge, BadgeVariant } from '../components/ui/Badge.js';
import { LoadingState, ErrorState } from '../components/ui/FeedbackStates.js';
import { ArrowClockwise, Check, GearSix, TrendUp, X } from '@phosphor-icons/react';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000';

function getDemandBadgeVariant(level?: DemandLevel): BadgeVariant {
  switch (level) {
    case DemandLevel.LOW:
      return 'success';
    case DemandLevel.MEDIUM:
      return 'neutral';
    case DemandLevel.HIGH:
      return 'warning';
    case DemandLevel.SURGE:
      return 'destructive';
    default:
      return 'neutral';
  }
}

function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || seconds < 0) return '-';
  if (seconds < 60) return '< 1 min';
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  const remainingMins = mins % 60;
  return `${hrs}h ${remainingMins}m`;
}

export function AdminPredictionsPage() {
  const { getToken } = useAuth();

  // State
  const [predictions, setPredictions] = useState<PredictionSummaryDTO[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isRecalculating, setIsRecalculating] = useState(false);
  const [recalculatedMsg, setRecalculatedMsg] = useState<string | null>(null);

  // Realtime Status
  const { liveState, connected: isSocketConnected } = useSocketConnection();

  // Fetch Latest Predictions
  const fetchPredictions = useCallback(async () => {
    try {
      const token = await getToken();
      const headers: Record<string, string> = {};
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const res = await fetch(`${API_BASE}/api/prediction/current`, { headers });
      if (!res.ok) {
        throw new Error(`Failed to load predictions (${res.status})`);
      }

      const data: PredictionSummaryDTO[] = await res.json();
      setPredictions(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load predictive demand data');
    } finally {
      setIsLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    fetchPredictions();
  }, [fetchPredictions]);

  // Reconnection Auto-Recovery
  useOnSocketReconnect(() => {
    void fetchPredictions();
  });

  // Realtime Prediction Stream Handler
  const handlePredictionUpdated = useCallback((payload: PredictionUpdatedPayload) => {
    setPredictions((prev) =>
      prev.map((p) =>
        p.serviceId === payload.serviceId
          ? {
              ...p,
              predictedWaitSeconds: payload.predictedWaitSeconds,
              demandLevel: payload.demandLevel,
              timestamp: payload.timestamp,
            }
          : p
      )
    );
  }, []);

  usePredictionSubscription(handlePredictionUpdated);

  // Recalculate On-Demand Trigger
  const handleRecalculate = async () => {
    setIsRecalculating(true);
    setRecalculatedMsg(null);
    try {
      const token = await getToken();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const res = await fetch(`${API_BASE}/api/prediction/recalculate`, {
        method: 'POST',
        headers,
      });

      if (!res.ok) {
        throw new Error(`Recalculation failed (${res.status})`);
      }

      const result: RecalculatePredictionResponseDTO = await res.json();
      setPredictions(result.predictions);
      setRecalculatedMsg(`Successfully re-forecasted ${result.totalServicesProcessed} services`);
      setTimeout(() => setRecalculatedMsg(null), 4000);
    } catch (err) {
      setRecalculatedMsg(`Error: ${err instanceof Error ? err.message : 'Failed to recalculate'}`);
    } finally {
      setIsRecalculating(false);
    }
  };

  // Derived Indicators
  const overallDemandLevel = useMemo(() => {
    if (predictions.length === 0) return DemandLevel.LOW;
    if (predictions.some((p) => p.demandLevel === DemandLevel.SURGE)) return DemandLevel.SURGE;
    if (predictions.some((p) => p.demandLevel === DemandLevel.HIGH)) return DemandLevel.HIGH;
    if (predictions.some((p) => p.demandLevel === DemandLevel.MEDIUM)) return DemandLevel.MEDIUM;
    return DemandLevel.LOW;
  }, [predictions]);

  const totalForecastedNextHour = useMemo(() => {
    return predictions.reduce((acc, p) => acc + (p.forecastedFootfallNextHour || 0), 0);
  }, [predictions]);

  const maxPredictedWaitSeconds = useMemo(() => {
    return predictions.reduce((max, p) => Math.max(max, p.predictedWaitSeconds || 0), 0);
  }, [predictions]);

  const totalWaitingCount = useMemo(() => {
    return predictions.reduce((acc, p) => acc + (p.waitingCount || 0), 0);
  }, [predictions]);

  if (isLoading) {
    return <LoadingState message="Loading Predictive Demand Engine..." />;
  }

  if (error) {
    return (
      <ErrorState
        title="Failed to Load Predictions"
        message={error}
        onRetry={fetchPredictions}
      />
    );
  }

  return (
    <div className="mx-auto max-w-[1500px] space-y-8">
      {/* 1. Page Header */}
      <section className="grid overflow-hidden border border-[var(--line-strong)] bg-[var(--surface-raised)] lg:grid-cols-[1fr_auto]">
        <div className="p-6 sm:p-8 lg:p-10">
          <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--ink-soft)]">Forecast / staffing decisions</span>
          <h1 className="mt-3 max-w-4xl text-4xl font-black tracking-[-0.05em] text-[var(--ink)] sm:text-5xl">Predictive demand engine</h1>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[var(--ink-soft)]">
            Statistical rush forecasting, expected citizen arrivals, and automated desk staffing suggestions
          </p>
        </div>

        <div className="flex min-w-[320px] flex-col justify-between gap-8 border-t border-[var(--line-strong)] bg-[var(--lavender)] p-6 lg:border-l lg:border-t-0 lg:p-8">
          <div className="inline-flex w-fit items-center gap-2 rounded-full border border-current/20 px-3 py-1.5 text-xs font-bold text-[var(--ink)]">
            <span
              className={`w-2 h-2 rounded-full ${
                isSocketConnected
                  ? 'bg-[#18B981] animate-pulse'
                  : liveState === 'reconnecting'
                  ? 'bg-amber-500 animate-pulse'
                  : 'bg-slate-400'
              }`}
            />
            <span>
              {isSocketConnected ? 'Live model active' : liveState === 'reconnecting' ? 'Reconnecting...' : 'Offline'}
            </span>
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={handleRecalculate}
            disabled={isRecalculating}
            className="text-xs font-bold"
          >
            <span className="inline-flex items-center gap-2"><ArrowClockwise size={15} />{isRecalculating ? 'Recalculating...' : 'Re-forecast demand'}</span>
          </Button>
        </div>
      </section>

      {recalculatedMsg && (
        <div className="flex items-center justify-between border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-900">
          <span className="inline-flex items-center gap-2"><Check size={15} weight="bold" />{recalculatedMsg}</span>
          <button type="button" onClick={() => setRecalculatedMsg(null)} className="font-bold opacity-60 hover:opacity-100">
            <X size={15} weight="bold" />
          </button>
        </div>
      )}

      {/* 2. Top Forecast KPI Grid (4 Cards) */}
      <section className="grid grid-cols-2 gap-px overflow-hidden border border-[var(--line-strong)] bg-[var(--line)] lg:grid-cols-4">
        {/* Demand Level - Dark Navy Card */}
        <div className="space-y-1 bg-[var(--navy)] p-5 text-white sm:p-6">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
            Centre Rush Index
          </span>
          <div className="text-2xl sm:text-3xl font-black tracking-tight text-white flex items-center gap-2">
            <span
              className={`w-3 h-3 rounded-full ${
                overallDemandLevel === DemandLevel.LOW
                  ? 'bg-[#18B981]'
                  : overallDemandLevel === DemandLevel.MEDIUM
                  ? 'bg-blue-400'
                  : overallDemandLevel === DemandLevel.HIGH
                  ? 'bg-amber-400'
                  : 'bg-rose-500 animate-pulse'
              }`}
            />
            {overallDemandLevel}
          </div>
          <p className="text-xs text-slate-400">Projected congestion tier</p>
        </div>

        {/* Next Hour Footfall Influx */}
        <div className="space-y-1 bg-[var(--surface-raised)] p-5 sm:p-6">
          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 block">
            Projected Next Hour
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-emerald-600">
            +{totalForecastedNextHour}
          </div>
          <p className="text-xs text-slate-500">Expected citizen arrivals</p>
        </div>

        {/* Max Projected Wait Time */}
        <div className="space-y-1 bg-[var(--surface-raised)] p-5 sm:p-6">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
            Max Projected Wait
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-[#0B1220]">
            {formatDuration(maxPredictedWaitSeconds)}
          </div>
          <p className="text-xs text-slate-500">Peak department queue delay</p>
        </div>

        {/* Observed Waiting Depth */}
        <div className="space-y-1 bg-[var(--surface-raised)] p-5 sm:p-6">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
            Observed Queue Depth
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-[#0B1220]">
            {totalWaitingCount}
          </div>
          <p className="text-xs text-slate-500">Citizens currently waiting</p>
        </div>
      </section>

      {/* 3. Section: Service-by-Service Predictive Demand Forecasting Matrix */}
      <section className="overflow-hidden border border-[var(--line-strong)] bg-[var(--surface-raised)]">
        <div className="p-5 pb-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[#0B1220] tracking-tight">
              Service Demand & Wait Time Projections
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Forward-looking queuing workloads, expected arrivals, and recommended desk allocation
            </p>
          </div>

          <Badge variant="neutral" size="sm">
            {predictions.length} Services Evaluated
          </Badge>
        </div>

        <div className="p-0">
          {predictions.length === 0 ? (
            <div className="p-12 text-center text-slate-400 text-xs space-y-2">
              <TrendUp size={28} weight="duotone" className="mx-auto" />
              <p className="font-medium text-slate-600">No active services to predict.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50/75 border-b border-slate-200/80 text-[10px] uppercase font-bold text-slate-500 tracking-wider">
                    <th className="py-3 px-4">Prefix</th>
                    <th className="py-3 px-4">Service Department</th>
                    <th className="py-3 px-4 text-center">Waiting (Observed)</th>
                    <th className="py-3 px-4 text-center">Active Desks</th>
                    <th className="py-3 px-4 text-center">Projected Influx</th>
                    <th className="py-3 px-4 text-center">Est. Wait Time</th>
                    <th className="py-3 px-4 text-center">Demand Tier</th>
                    <th className="py-3 px-4 text-left">Operational Recommendation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {predictions.map((pred) => (
                    <tr key={pred.serviceId} className="hover:bg-slate-50/60 transition">
                      {/* Prefix */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="px-2.5 py-1 rounded-md bg-[#0B1220] font-mono font-bold text-white text-[11px] tracking-wider">
                          {pred.serviceCode || 'SVC'}
                        </span>
                      </td>

                      {/* Service Name */}
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-[#0B1220]">{pred.serviceName}</div>
                      </td>

                      {/* Waiting (Observed) */}
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <span className="font-mono font-black text-[#0B1220] text-sm">
                          {pred.waitingCount}
                        </span>
                      </td>

                      {/* Active Desks */}
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <span className="font-mono font-semibold text-slate-700">
                          {pred.activeCountersCount}
                        </span>
                      </td>

                      {/* Projected Influx */}
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <span className="font-mono font-bold text-emerald-700">
                          +{pred.forecastedFootfallNextHour}
                        </span>
                      </td>

                      {/* Estimated Wait */}
                      <td className="py-3.5 px-4 text-center font-mono font-medium text-slate-800 whitespace-nowrap">
                        {formatDuration(pred.predictedWaitSeconds)}
                      </td>

                      {/* Demand Tier */}
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <Badge variant={getDemandBadgeVariant(pred.demandLevel)} size="sm">
                          {pred.demandLevel}
                        </Badge>
                      </td>

                      {/* Recommendation */}
                      <td className="py-3.5 px-4 text-slate-700 text-[11px] max-w-xs">
                        <span className="leading-relaxed block">
                          {pred.recommendation || 'Operating within standard parameters.'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* 4. Model Architecture Notice Box */}
      <div className="space-y-1.5 border border-[var(--line)] bg-[var(--surface-muted)] p-5 text-xs text-[var(--ink-soft)]">
        <span className="flex items-center gap-2 text-xs font-bold text-[var(--ink)]">
          <GearSix size={16} weight="duotone" />Deterministic queuing and demand model
        </span>
        <p className="text-[11px] text-slate-500 leading-relaxed">
          GATIMAAN’s predictive demand engine uses a pure TypeScript deterministic calculation. Next-hour footfall is projected via recency-weighted Exponential Moving Average (EMA) over historical snapshots, combined with live counter resolution rates and active citizen queues. No external black-box models or third-party cloud dependencies are used.
        </p>
      </div>
    </div>
  );
}
