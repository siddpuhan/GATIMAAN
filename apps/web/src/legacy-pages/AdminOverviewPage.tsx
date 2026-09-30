import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@clerk/nextjs';
import {
  ServiceDTO,
  CounterWithSessionDTO,
  FootfallSummaryDTO,
  PredictionSummaryDTO,
  DemandLevel,
  FootfallUpdatedPayload,
  PredictionUpdatedPayload,
  ServiceUpdatedPayload,
} from '@gatimaan/shared';
import {
  useFootfallSubscription,
  usePredictionSubscription,
  useServicesSubscription,
} from '../hooks/useRealtime.js';
import { useSocketConnection, useOnSocketReconnect } from '../hooks/useSocketConnection.js';
import { Button } from '../components/ui/Button.js';
import { Badge, BadgeVariant } from '../components/ui/Badge.js';
import { LoadingState } from '../components/ui/FeedbackStates.js';

function getIotDeviceStatus(lastEventAt: string | Date | null | undefined): {
  isOnline: boolean;
  label: string;
  dotColor: string;
} {
  if (!lastEventAt) {
    return {
      isOnline: false,
      label: 'Standby · No IoT events recorded today',
      dotColor: 'bg-slate-400',
    };
  }
  const date = new Date(lastEventAt);
  const now = new Date();
  const diffSec = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 1000));

  if (diffSec <= 120) {
    const timeText = diffSec < 5 ? 'Just now' : `${diffSec}s ago`;
    return {
      isOnline: true,
      label: `Device online · Last seen ${timeText}`,
      dotColor: 'bg-[#18B981]',
    };
  } else if (diffSec < 3600) {
    const mins = Math.floor(diffSec / 60);
    return {
      isOnline: false,
      label: `Device offline · Last seen ${mins}m ago`,
      dotColor: 'bg-amber-500',
    };
  } else {
    const hours = Math.floor(diffSec / 3600);
    return {
      isOnline: false,
      label: `Device offline · Last seen ${hours}h ago`,
      dotColor: 'bg-slate-400',
    };
  }
}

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

function getCleanOperatorName(user?: { name: string | null; email: string } | null): string {
  if (!user) return 'Operator active';
  if (user.name && !user.name.startsWith('user_')) {
    return user.name;
  }
  if (user.email) {
    const emailPrefix = user.email.split('@')[0];
    if (!emailPrefix.startsWith('user_')) {
      return emailPrefix;
    }
  }
  return 'Operator active';
}

export function AdminOverviewPage() {
  const { getToken } = useAuth();

  // State Containers
  const [services, setServices] = useState<ServiceDTO[]>([]);
  const [counters, setCounters] = useState<CounterWithSessionDTO[]>([]);
  const [footfall, setFootfall] = useState<FootfallSummaryDTO | null>(null);
  const [predictions, setPredictions] = useState<PredictionSummaryDTO[]>([]);

  // Runtime states
  const [isLoading, setIsLoading] = useState(true);
  const { liveState, connected: isSocketConnected } = useSocketConnection();

  // Primary Data Ingestion Fetcher
  const fetchOverviewData = useCallback(async () => {
    try {
      const token = await getToken();
      const authHeaders: Record<string, string> = {};
      if (token) {
        authHeaders['Authorization'] = `Bearer ${token}`;
      }

      const [servicesRes, countersRes, footfallRes, predictionsRes] = await Promise.all([
        fetch(`${API_BASE}/api/services`, { headers: authHeaders }),
        fetch(`${API_BASE}/api/counters`, { headers: authHeaders }),
        fetch(`${API_BASE}/api/footfall/current`, { headers: authHeaders }),
        fetch(`${API_BASE}/api/prediction/current`, { headers: authHeaders }),
      ]);

      if (servicesRes.ok) {
        const servicesData: ServiceDTO[] = await servicesRes.json();
        setServices(servicesData);
      }

      if (countersRes.ok) {
        const countersData: CounterWithSessionDTO[] = await countersRes.json();
        setCounters(countersData);
      }

      if (footfallRes.ok) {
        const footfallData: FootfallSummaryDTO = await footfallRes.json();
        setFootfall(footfallData);
      }

      if (predictionsRes.ok) {
        const predictionsData: PredictionSummaryDTO[] = await predictionsRes.json();
        setPredictions(predictionsData);
      }
    } catch {
      // Keep silent fallback on polling failure to prevent jarring UI error alerts
    } finally {
      setIsLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    fetchOverviewData();
  }, [fetchOverviewData]);

  // Reconnection recovery (Phase 14)
  const handleSocketReconnect = useCallback(() => {
    void fetchOverviewData();
  }, [fetchOverviewData]);

  useOnSocketReconnect(handleSocketReconnect);

  // Realtime Subscriptions
  const handleServiceUpdated = useCallback((payload: ServiceUpdatedPayload) => {
    setServices((prev) => {
      const exists = prev.some((s) => s.id === payload.service.id);
      if (payload.service.isActive) {
        if (exists) {
          return prev.map((s) => (s.id === payload.service.id ? payload.service : s));
        }
        return [...prev, payload.service];
      }
      return prev.filter((s) => s.id !== payload.service.id);
    });
  }, []);

  useServicesSubscription(handleServiceUpdated);

  const handleFootfallUpdated = useCallback((payload: FootfallUpdatedPayload) => {
    setFootfall((prev) => {
      if (!prev) {
        return {
          currentOccupancy: payload.currentOccupancy,
          todayCountIn: payload.eventType === 'IN' ? 1 : 0,
          todayCountOut: payload.eventType === 'OUT' ? 1 : 0,
          peakOccupancyToday: payload.currentOccupancy,
          lastEventAt: payload.timestamp,
        };
      }
      return {
        ...prev,
        currentOccupancy: payload.currentOccupancy,
        todayCountIn: payload.eventType === 'IN' ? prev.todayCountIn + 1 : prev.todayCountIn,
        todayCountOut: payload.eventType === 'OUT' ? prev.todayCountOut + 1 : prev.todayCountOut,
        peakOccupancyToday: Math.max(prev.peakOccupancyToday, payload.currentOccupancy),
        lastEventAt: payload.timestamp,
      };
    });
  }, []);

  useFootfallSubscription(handleFootfallUpdated);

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

  // Derived Top-Level Indicators
  const activeCounters = useMemo(
    () => counters.filter((c) => c.currentSession && c.currentSession.isActive),
    [counters]
  );
  const activeServices = useMemo(() => services.filter((s) => s.isActive), [services]);

  const totalWaitingCount = useMemo(() => {
    return predictions.reduce((acc, p) => acc + (p.waitingCount || 0), 0);
  }, [predictions]);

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

  const predictionMap = useMemo(() => {
    const map = new Map<string, PredictionSummaryDTO>();
    predictions.forEach((p) => map.set(p.serviceId, p));
    return map;
  }, [predictions]);

  if (isLoading) {
    return <LoadingState message="Loading centre overview..." />;
  }

  return (
    <div className="mx-auto max-w-[1500px] space-y-8">
      {/* Editorial operations masthead */}
      <section className="grid overflow-hidden border border-[var(--line-strong)] bg-[var(--surface-raised)] lg:grid-cols-[1.35fr_0.65fr]">
        <div className="flex min-h-64 flex-col justify-between p-6 sm:p-9 lg:p-12">
          <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-[var(--ink-soft)]">
            Centre control room / live operations
          </span>
          <div className="mt-12 max-w-3xl">
            <h1 className="text-4xl font-semibold tracking-[-0.055em] text-[var(--ink)] sm:text-5xl lg:text-6xl">
              Every queue,
              <br />
              one clear view.
            </h1>
            <p className="mt-5 max-w-xl text-sm leading-6 text-[var(--ink-soft)]">
              Live service demand, active desks, citizen flow, and the next operational move.
            </p>
          </div>
        </div>

        <div className="flex min-h-64 flex-col justify-between border-t border-[var(--line-strong)] bg-[var(--accent)] p-6 text-[var(--accent-ink)] sm:p-9 lg:border-l lg:border-t-0 lg:p-10">
          <div className="flex items-center justify-between gap-4">
            <span className="text-[11px] font-bold uppercase tracking-[0.2em]">System status</span>
            <span className="inline-flex items-center gap-2 rounded-full border border-current/25 px-3 py-1 text-xs font-bold">
              <span
                className={`h-2 w-2 rounded-full ${
                  isSocketConnected
                    ? 'bg-current animate-pulse'
                    : liveState === 'reconnecting'
                    ? 'bg-amber-700 animate-pulse'
                    : 'bg-slate-700'
                }`}
              />
              {isSocketConnected ? 'Live' : liveState === 'reconnecting' ? 'Reconnecting...' : 'Offline'}
            </span>
          </div>
          <div>
            <p className="text-6xl font-black tracking-[-0.06em] sm:text-7xl">{totalWaitingCount}</p>
            <p className="mt-2 max-w-xs text-sm font-medium leading-5">
              citizens currently waiting across {activeServices.length} active services
            </p>
          </div>
        </div>
      </section>

      {/* One operational readout, rather than a row of disconnected cards */}
      <section className="overflow-hidden border border-[var(--line-strong)] bg-[var(--surface-raised)]">
        <div className="grid grid-cols-2 divide-x divide-y divide-[var(--line)] md:grid-cols-5 md:divide-y-0">
          <div className="p-5 sm:p-6">
            <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--ink-soft)]">Active desks</span>
            <p className="mt-4 font-mono text-3xl font-black text-[var(--ink)]">
              {activeCounters.length}<span className="text-base font-normal text-[var(--ink-soft)]">/{counters.length}</span>
            </p>
          </div>
          <div className="p-5 sm:p-6">
            <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--ink-soft)]">Services</span>
            <p className="mt-4 font-mono text-3xl font-black text-[var(--ink)]">
              {activeServices.length}<span className="text-base font-normal text-[var(--ink-soft)]">/{services.length}</span>
            </p>
          </div>
          <div className="p-5 sm:p-6">
            <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--ink-soft)]">Inside centre</span>
            <p className="mt-4 font-mono text-3xl font-black text-[var(--ink)]">{footfall?.currentOccupancy ?? 0}</p>
          </div>
          <div className="p-5 sm:p-6">
            <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--ink-soft)]">Next hour</span>
            <p className="mt-4 font-mono text-3xl font-black text-[var(--ink)]">+{totalForecastedNextHour}</p>
          </div>
          <div className="col-span-2 bg-[var(--navy)] p-5 text-white md:col-span-1 sm:p-6">
            <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Demand</span>
            <p className="mt-4 flex items-center gap-2 text-2xl font-black">
              <span className={`h-2.5 w-2.5 rounded-full ${overallDemandLevel === DemandLevel.SURGE ? 'bg-rose-400 animate-pulse' : 'bg-[var(--accent)]'}`} />
              {overallDemandLevel}
            </p>
          </div>
        </div>
      </section>

      {/* Service queues and forecast share one continuous operations frame. */}
      <section className="grid items-stretch gap-px overflow-hidden border border-[var(--line-strong)] bg-[var(--line)] lg:grid-cols-12">
        {/* Left (8 cols): Service Queues */}
        <div className="lg:col-span-8">
          <div className="h-full overflow-hidden bg-[var(--surface-raised)]">
            <div className="flex flex-row items-center justify-between border-b border-[var(--line)] p-5 sm:p-6">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--ink-soft)]">Live workload</span>
                <h3 className="mt-1 text-xl font-black tracking-tight text-[var(--ink)]">Service queues</h3>
                <p className="mt-1 text-xs text-[var(--ink-soft)]">Waiting citizens and estimated service time</p>
              </div>
              <Link to="/admin/queue">
                <Button variant="ghost" size="sm" className="text-xs font-bold">
                  <span>Open queue desk</span>
                </Button>
              </Link>
            </div>
            <div className="p-5">
              {activeServices.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">No services currently active.</p>
              ) : (
                <div className="divide-y divide-[var(--line)] overflow-hidden border border-[var(--line)] bg-[var(--surface-raised)]">
                  {activeServices.map((service) => {
                    const pred = predictionMap.get(service.id);
                    const waiting = pred?.waitingCount ?? 0;
                    const waitSecs = pred?.predictedWaitSeconds ?? null;
                    const demand = pred?.demandLevel ?? DemandLevel.LOW;

                    return (
                      <div
                        key={service.id}
                        className="flex flex-col justify-between gap-3 p-4 text-xs transition hover:bg-[var(--surface-muted)] sm:flex-row sm:items-center"
                      >
                        {/* Service Identity with Dark Navy Pill */}
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-14 text-center py-1 rounded-md bg-[#0B1220] font-mono font-bold text-white text-xs shrink-0 tracking-wider shadow-2xs">
                            {service.prefix}
                          </span>
                          <div className="min-w-0">
                            <span className="block truncate font-bold text-[var(--ink)]">
                              {service.name}
                            </span>
                            <span className="font-mono text-[11px] text-[var(--ink-soft)]">
                              Code: {service.code}
                            </span>
                          </div>
                        </div>

                        {/* Compact Stats */}
                        <div className="flex items-center justify-between sm:justify-end gap-5 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                          <div className="text-left sm:text-right">
                            <span className="text-[10px] uppercase font-bold text-slate-400 block">
                              Waiting
                            </span>
                            <span className="font-mono text-sm font-black text-[var(--ink)]">
                              {waiting}
                            </span>
                          </div>

                          <div className="min-w-[70px] text-left sm:text-right">
                            <span className="text-[10px] uppercase font-bold text-slate-400 block">
                              Est. wait
                            </span>
                            <span className="font-mono text-xs font-medium text-[var(--ink-soft)]">
                              {formatDuration(waitSecs)}
                            </span>
                          </div>

                          <div className="min-w-[65px] text-right">
                            <Badge variant={getDemandBadgeVariant(demand)} size="sm">
                              {demand}
                            </Badge>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right (4 cols): Forecast */}
        <div className="lg:col-span-4">
          <div className="h-full overflow-hidden bg-[var(--surface-raised)]">
            <div className="flex flex-row items-center justify-between border-b border-[var(--line)] p-5 sm:p-6">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--ink-soft)]">Plan ahead</span>
                <h3 className="mt-1 text-xl font-black tracking-tight text-[var(--ink)]">Forecast</h3>
                <p className="mt-1 text-xs text-[var(--ink-soft)]">Expected demand next hour</p>
              </div>
              <Link to="/admin/predictions">
                <Button variant="ghost" size="sm" className="text-xs font-bold">
                  <span>View details</span>
                </Button>
              </Link>
            </div>
            <div className="p-5 space-y-3.5 text-xs">
              {/* Dark Navy Inner Rush Panel */}
              <div className="space-y-2 border border-[var(--navy)] bg-[var(--navy)] p-5 text-white">
                <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 block">
                  Next Hour Footfall
                </span>
                <div className="font-mono text-4xl font-black text-[var(--accent)]">
                  +{totalForecastedNextHour}
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-xs">
                  <span className="text-slate-300">Expected Demand:</span>
                  <Badge variant={getDemandBadgeVariant(overallDemandLevel)} size="sm">
                    {overallDemandLevel}
                  </Badge>
                </div>
              </div>

              {predictions[0]?.recommendation && (
                <div className="border border-[var(--line)] bg-[var(--surface-muted)] p-4 text-[11px] leading-relaxed text-[var(--ink-soft)]">
                  <span className="mb-1 block font-semibold text-[var(--ink)]">Recommendation</span>
                  {predictions[0].recommendation}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Desks and centre movement use the same shared frame. */}
      <section className="grid items-stretch gap-px overflow-hidden border border-[var(--line-strong)] bg-[var(--line)] lg:grid-cols-12">
        {/* Left (8 cols): Counter Status */}
        <div className="lg:col-span-8">
          <div className="h-full overflow-hidden bg-[var(--surface-raised)]">
            <div className="flex flex-row items-center justify-between border-b border-[var(--line)] p-5 sm:p-6">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--ink-soft)]">Front desk</span>
                <h3 className="mt-1 text-xl font-black tracking-tight text-[var(--ink)]">Counter status</h3>
                <p className="mt-1 text-xs text-[var(--ink-soft)]">Desk utilization and operator sessions</p>
              </div>
              <Link to="/admin/counters">
                <Button variant="ghost" size="sm" className="text-xs font-bold">
                  <span>Manage counters</span>
                </Button>
              </Link>
            </div>
            <div className="p-5">
              {counters.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">No counters configured yet.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {counters.map((counter) => {
                    const session = counter.currentSession;
                    const isShiftOpen = Boolean(session?.isActive);
                    const operatorName = getCleanOperatorName(session?.user);

                    return (
                      <div
                        key={counter.id}
                        className={`flex items-center justify-between gap-3 border p-4 text-xs transition ${
                          isShiftOpen
                            ? 'bg-emerald-50/40 border-emerald-300/80'
                            : 'bg-slate-50/70 border-slate-200/90'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-[#0B1220]">
                              Counter {String(counter.counterNumber).padStart(2, '0')}
                            </span>
                            <span className="text-slate-500 truncate">• {counter.name}</span>
                          </div>
                          <span className={`text-[11px] block mt-0.5 truncate ${isShiftOpen ? 'text-emerald-700 font-medium' : 'text-slate-400'}`}>
                            {isShiftOpen ? operatorName : 'Desk Idle'}
                          </span>
                        </div>

                        <div className="shrink-0">
                          {isShiftOpen ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100/80 text-emerald-800 border border-emerald-200">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#18B981] animate-pulse" />
                              Active
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-slate-200/70 text-slate-600">
                              Idle
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right (4 cols): Footfall */}
        <div className="lg:col-span-4">
          <div className="h-full overflow-hidden bg-[var(--surface-raised)]">
            <div className="flex flex-row items-center justify-between border-b border-[var(--line)] p-5 sm:p-6">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--ink-soft)]">Building flow</span>
                <h3 className="mt-1 text-xl font-black tracking-tight text-[var(--ink)]">Footfall</h3>
                <p className="mt-1 text-xs text-[var(--ink-soft)]">IoT entry and exit telemetry</p>
              </div>
              <Link to="/admin/footfall">
                <Button variant="ghost" size="sm" className="text-xs font-bold">
                  <span>View footfall</span>
                </Button>
              </Link>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-3 bg-emerald-50/50 border border-emerald-200/80 rounded-xl">
                  <span className="text-[10px] font-bold uppercase text-emerald-800/80 block">
                    Today Entries
                  </span>
                  <span className="text-xl font-mono font-black text-emerald-950 block mt-0.5">
                    +{footfall?.todayCountIn ?? 0}
                  </span>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200/90 rounded-xl">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                    Today Exits
                  </span>
                  <span className="text-xl font-mono font-black text-slate-800 block mt-0.5">
                    -{footfall?.todayCountOut ?? 0}
                  </span>
                </div>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200/90 rounded-xl space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-500">Current Occupancy:</span>
                  <span className="font-mono font-bold text-[#0B1220]">
                    {footfall?.currentOccupancy ?? 0}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-500">Peak Today:</span>
                  <span className="font-mono font-medium text-slate-700">
                    {footfall?.peakOccupancyToday ?? 0}
                  </span>
                </div>
                {(() => {
                  const iotStatus = getIotDeviceStatus(footfall?.lastEventAt);
                  return (
                    <div className="flex items-center justify-between text-[11px] pt-1.5 border-t border-slate-200/70">
                      <span className="text-slate-500">IoT Gate Status:</span>
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 text-right">
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${iotStatus.dotColor} ${iotStatus.isOnline ? 'animate-pulse' : ''}`} />
                        <span>{iotStatus.label}</span>
                      </span>
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
