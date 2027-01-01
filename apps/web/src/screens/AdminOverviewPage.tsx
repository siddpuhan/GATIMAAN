import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@clerk/clerk-react';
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


const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000';
type Section = 'services' | 'counters' | 'footfall' | 'predictions';
type LoadStatus = 'loading' | 'ready' | 'error';
const initialStatus: Record<Section, LoadStatus> = {
  services: 'loading', counters: 'loading', footfall: 'loading', predictions: 'loading',
};
function statusText(status: LoadStatus): string {
  return status === 'loading' ? 'Loading…' : 'Unavailable';
}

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
  if (seconds === null || seconds === undefined || seconds < 0) return '—';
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
  const [status, setStatus] = useState(initialStatus);
  const requestVersion = useRef(0);
  const { liveState, connected: isSocketConnected } = useSocketConnection();

  // Load each section independently so one slow endpoint cannot block the dashboard.
  const fetchOverviewData = useCallback(async () => {
    const version = ++requestVersion.current;
    setStatus(initialStatus);
    try {
      const token = await getToken();
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const load = async <T,>(section: Section, path: string, update: (data: T) => void) => {
        try {
          const response = await fetch(`${API_BASE}${path}`, { headers, signal: AbortSignal.timeout(30000) });
          if (!response.ok) throw new Error(`Request failed: ${response.status}`);
          const data = await response.json() as T;
          if (version === requestVersion.current) {
            update(data);
            setStatus((prev) => ({ ...prev, [section]: 'ready' }));
          }
        } catch {
          if (version === requestVersion.current) setStatus((prev) => ({ ...prev, [section]: 'error' }));
        }
      };
      await Promise.all([
        load<ServiceDTO[]>('services', '/api/services', setServices),
        load<CounterWithSessionDTO[]>('counters', '/api/counters', setCounters),
        load<FootfallSummaryDTO>('footfall', '/api/footfall/current', setFootfall),
        load<PredictionSummaryDTO[]>('predictions', '/api/prediction/current', setPredictions),
      ]);
    } catch {
      if (version === requestVersion.current) {
        setStatus({ services: 'error', counters: 'error', footfall: 'error', predictions: 'error' });
      }
    }
  }, [getToken]);

  useEffect(() => {
    void fetchOverviewData();
    return () => { requestVersion.current += 1; };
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

  return (
    <div className="admin-dashboard space-y-6">
      {/* 1. Page Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-1">
        <div>
          <span className="admin-overview-eyebrow">GATIMAAN / OPERATIONS</span>
          <h1 className="text-2xl font-bold text-[#0B1220] tracking-tight">Centre Overview</h1>
          <p className="text-xs text-slate-500 mt-0.5">Live operational status across services, queues, and counters</p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white border border-[#0B1220]/15 text-xs text-slate-700 font-medium shadow-2xs">
            <span
              className={`w-2 h-2 rounded-full ${
                isSocketConnected
                  ? 'bg-[#18B981] animate-pulse'
                  : liveState === 'reconnecting'
                  ? 'bg-amber-500 animate-pulse'
                  : 'bg-slate-400'
              }`}
            />
            <span className="font-semibold text-[#0B1220]">
              {isSocketConnected ? 'Live' : liveState === 'reconnecting' ? 'Reconnecting…' : 'Offline'}
            </span>
          </div>
        </div>
      </div>

      {Object.values(status).includes('error') && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <span>Some dashboard data could not be loaded.</span>
          <button type="button" className="font-semibold underline" onClick={() => void fetchOverviewData()}>Try again</button>
        </div>
      )}

      {/* 2. KPI Section (5 Cards with Navy Anchor Card) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        {/* Active Desks */}
        <div className="p-4 bg-white rounded-2xl border border-[#0B1220]/15 shadow-2xs space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
            Active Desks
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-[#0B1220]">
            {status.counters === 'ready' ? <>{activeCounters.length} <span className="text-base font-normal text-slate-400">/ {counters.length}</span></> : statusText(status.counters)}
          </div>
          <p className="text-xs text-slate-500">
            {status.counters !== 'ready' ? statusText(status.counters) : activeCounters.length > 0
              ? `${activeCounters.length} desk${activeCounters.length > 1 ? 's' : ''} serving citizens`
              : 'All desks idle'}
          </p>
        </div>

        {/* Active Services */}
        <div className="p-4 bg-white rounded-2xl border border-[#0B1220]/15 shadow-2xs space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
            Active Services
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-[#0B1220]">
            {status.services === 'ready' ? <>{activeServices.length} <span className="text-base font-normal text-slate-400">/ {services.length}</span></> : statusText(status.services)}
          </div>
          <p className="text-xs text-slate-500">
            {status.services === 'ready' ? `${activeServices.length} service${activeServices.length > 1 ? 's' : ''} available` : statusText(status.services)}
          </p>
        </div>

        {/* Waiting Citizens */}
        <div className="p-4 bg-white rounded-2xl border border-[#0B1220]/15 shadow-2xs space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
            Waiting Citizens
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-[#0B1220]">
            {status.predictions === 'ready' ? totalWaitingCount : statusText(status.predictions)}
          </div>
          <p className="text-xs text-slate-500">In facilitation queue</p>
        </div>

        {/* Centre Occupancy */}
        <div className="p-4 bg-white rounded-2xl border border-[#0B1220]/15 shadow-2xs space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
            Centre Occupancy
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-[#0B1220]">
            {status.footfall === 'ready' ? footfall?.currentOccupancy ?? '—' : statusText(status.footfall)}
          </div>
          <p className="text-xs text-slate-500">
            {status.footfall !== 'ready' ? statusText(status.footfall) : footfall?.peakOccupancyToday
              ? `Peak today: ${footfall.peakOccupancyToday}`
              : 'Citizens inside centre'}
          </p>
        </div>

        {/* Demand Level - Distinct Dark Navy Accent Card */}
        <div className="p-4 bg-[#0B1220] text-white rounded-2xl border border-[#0B1220] shadow-sm space-y-1 col-span-2 sm:col-span-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
            Centre Demand
          </span>
          <div className="text-2xl sm:text-3xl font-black tracking-tight text-white flex items-center gap-2">
            <span
              className={`w-3 h-3 rounded-full ${status.predictions !== 'ready' ? 'bg-slate-400' :
                overallDemandLevel === DemandLevel.LOW
                  ? 'bg-[#18B981]'
                  : overallDemandLevel === DemandLevel.MEDIUM
                  ? 'bg-blue-400'
                  : overallDemandLevel === DemandLevel.HIGH
                  ? 'bg-amber-400'
                  : 'bg-rose-500 animate-pulse'
              }`}
            />
            {status.predictions === 'ready' ? overallDemandLevel : statusText(status.predictions)}
          </div>
          <p className="text-xs text-slate-400">Live rush index</p>
        </div>
      </div>

      {/* 3. Section 1: Service Queues + Forecast */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left (8 cols): Service Queues */}
        <div className="lg:col-span-8">
          <div className="bg-white rounded-2xl border border-[#0B1220]/15 shadow-2xs overflow-hidden">
            <div className="p-5 pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#0B1220] tracking-tight">Service Queues</h3>
                <p className="text-xs text-slate-500 mt-0.5">Current waiting citizens and estimated wait time by service</p>
              </div>
              <Link to="/admin/queue">
                <Button variant="ghost" size="sm" className="text-xs font-bold text-[#0B1220] hover:bg-slate-100">
                  <span>Open Queue Desk →</span>
                </Button>
              </Link>
            </div>
            <div className="p-5">
              {status.services !== 'ready' ? (
                <p role="status" className="text-xs text-slate-500 py-6 text-center">{statusText(status.services)}</p>
              ) : activeServices.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">No services currently active.</p>
              ) : (
                <div className="divide-y divide-slate-100 border border-[#0B1220]/10 rounded-xl overflow-hidden bg-white">
                  {activeServices.map((service) => {
                    const pred = predictionMap.get(service.id);
                    const waiting = pred?.waitingCount ?? '—';
                    const waitSecs = pred?.predictedWaitSeconds ?? null;
                    const demand = pred?.demandLevel;

                    return (
                      <div
                        key={service.id}
                        className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs hover:bg-slate-50/70 transition"
                      >
                        {/* Service Identity with Dark Navy Pill */}
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-14 text-center py-1 rounded-md bg-[#0B1220] font-mono font-bold text-white text-xs shrink-0 tracking-wider shadow-2xs">
                            {service.prefix}
                          </span>
                          <div className="min-w-0">
                            <span className="font-bold text-[#0B1220] block truncate">
                              {service.name}
                            </span>
                            <span className="text-[11px] text-slate-400 font-mono">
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
                            <span className="font-mono font-black text-[#0B1220] text-sm">
                              {waiting}
                            </span>
                          </div>

                          <div className="text-left sm:text-right min-w-[70px]">
                            <span className="text-[10px] uppercase font-bold text-slate-400 block">
                              Est. wait
                            </span>
                            <span className="font-mono font-medium text-slate-700 text-xs">
                              {formatDuration(waitSecs)}
                            </span>
                          </div>

                          <div className="min-w-[65px] text-right">
                            <Badge variant={getDemandBadgeVariant(demand)} size="sm">
                              {demand ?? (status.predictions === 'loading' ? 'Loading…' : 'Unavailable')}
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
          <div className="bg-white rounded-2xl border border-[#0B1220]/15 shadow-2xs overflow-hidden">
            <div className="p-5 pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#0B1220] tracking-tight">Forecast</h3>
                <p className="text-xs text-slate-500 mt-0.5">Expected demand next hour</p>
              </div>
              <Link to="/admin/predictions">
                <Button variant="ghost" size="sm" className="text-xs font-bold text-[#0B1220] hover:bg-slate-100">
                  <span>View Details →</span>
                </Button>
              </Link>
            </div>
            <div className="p-5 space-y-3.5 text-xs">
              {/* Dark Navy Inner Rush Panel */}
              <div className="p-4 bg-[#0B1220] text-white border border-[#0B1220] rounded-xl space-y-2 shadow-xs">
                <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 block">
                  Next Hour Footfall
                </span>
                <div className="text-3xl font-black font-mono text-[#18B981]">
                  {status.predictions === 'ready' ? `+${totalForecastedNextHour}` : statusText(status.predictions)}
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-xs">
                  <span className="text-slate-300">Expected Demand:</span>
                  <Badge variant={status.predictions === 'ready' ? getDemandBadgeVariant(overallDemandLevel) : 'neutral'} size="sm">
                    {status.predictions === 'ready' ? overallDemandLevel : statusText(status.predictions)}
                  </Badge>
                </div>
              </div>

              {predictions[0]?.recommendation && (
                <div className="p-3 bg-slate-50 border border-slate-200/90 rounded-xl text-slate-700 text-[11px] leading-relaxed">
                  <span className="font-semibold text-[#0B1220] block mb-0.5">Recommendation</span>
                  {predictions[0].recommendation}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 4. Section 2: Counter Status + Footfall */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left (8 cols): Counter Status */}
        <div className="lg:col-span-8">
          <div className="bg-white rounded-2xl border border-[#0B1220]/15 shadow-2xs overflow-hidden">
            <div className="p-5 pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#0B1220] tracking-tight">Counter Status</h3>
                <p className="text-xs text-slate-500 mt-0.5">Live desk utilization and active operator sessions</p>
              </div>
              <Link to="/admin/counters">
                <Button variant="ghost" size="sm" className="text-xs font-bold text-[#0B1220] hover:bg-slate-100">
                  <span>Manage Counters →</span>
                </Button>
              </Link>
            </div>
            <div className="p-5">
              {status.counters !== 'ready' ? (
                <p role="status" className="text-xs text-slate-500 py-6 text-center">{statusText(status.counters)}</p>
              ) : counters.length === 0 ? (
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
                        className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 text-xs transition shadow-2xs ${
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
          <div className="bg-white rounded-2xl border border-[#0B1220]/15 shadow-2xs overflow-hidden">
            <div className="p-5 pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#0B1220] tracking-tight">Footfall</h3>
                <p className="text-xs text-slate-500 mt-0.5">Recorded entries and exits</p>
              </div>
              <Link to="/admin/footfall">
                <Button variant="ghost" size="sm" className="text-xs font-bold text-[#0B1220] hover:bg-slate-100">
                  <span>View Footfall →</span>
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
                    {status.footfall === 'ready' ? `+${footfall?.todayCountIn ?? 0}` : statusText(status.footfall)}
                  </span>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200/90 rounded-xl">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                    Today Exits
                  </span>
                  <span className="text-xl font-mono font-black text-slate-800 block mt-0.5">
                    {status.footfall === 'ready' ? `-${footfall?.todayCountOut ?? 0}` : statusText(status.footfall)}
                  </span>
                </div>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200/90 rounded-xl space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-500">Current Occupancy:</span>
                  <span className="font-mono font-bold text-[#0B1220]">
                    {status.footfall === 'ready' ? footfall?.currentOccupancy ?? '—' : statusText(status.footfall)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-500">Peak Today:</span>
                  <span className="font-mono font-medium text-slate-700">
                    {status.footfall === 'ready' ? footfall?.peakOccupancyToday ?? '—' : statusText(status.footfall)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

    </div>
  );
}
