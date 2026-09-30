import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '@clerk/nextjs';
import {
  ServiceDTO,
  CounterWithSessionDTO,
  FootfallSummaryDTO,
  FootfallSnapshotDTO,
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
import { LoadingState, ErrorState } from '../components/ui/FeedbackStates.js';
import { ArrowClockwise, ChartBar } from '@phosphor-icons/react';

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

export function AdminAnalyticsPage() {
  const { getToken } = useAuth();

  // State Containers
  const [services, setServices] = useState<ServiceDTO[]>([]);
  const [counters, setCounters] = useState<CounterWithSessionDTO[]>([]);
  const [footfall, setFootfall] = useState<FootfallSummaryDTO | null>(null);
  const [snapshots, setSnapshots] = useState<FootfallSnapshotDTO[]>([]);
  const [predictions, setPredictions] = useState<PredictionSummaryDTO[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Realtime Status
  const { liveState, connected: isSocketConnected } = useSocketConnection();

  // Primary Data Fetcher
  const fetchAnalyticsData = useCallback(async (isManual = false) => {
    if (isManual) setIsRefreshing(true);
    try {
      const token = await getToken();
      const headers: Record<string, string> = {};
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const [servicesRes, countersRes, footfallRes, snapshotsRes, predictionsRes] =
        await Promise.all([
          fetch(`${API_BASE}/api/services`, { headers }),
          fetch(`${API_BASE}/api/counters`, { headers }),
          fetch(`${API_BASE}/api/footfall/current`, { headers }),
          fetch(`${API_BASE}/api/footfall/snapshots`, { headers }),
          fetch(`${API_BASE}/api/prediction/current`, { headers }),
        ]);

      if (!servicesRes.ok && !countersRes.ok && !footfallRes.ok) {
        throw new Error('Failed to load operational analytics data');
      }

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

      if (snapshotsRes.ok) {
        const snapshotsData: FootfallSnapshotDTO[] = await snapshotsRes.json();
        setSnapshots(snapshotsData);
      }

      if (predictionsRes.ok) {
        const predictionsData: PredictionSummaryDTO[] = await predictionsRes.json();
        setPredictions(predictionsData);
      }

      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load analytics');
    } finally {
      setIsLoading(false);
      if (isManual) setIsRefreshing(false);
    }
  }, [getToken]);

  useEffect(() => {
    fetchAnalyticsData();
  }, [fetchAnalyticsData]);

  // Reconnection Auto-Recovery
  useOnSocketReconnect(() => {
    void fetchAnalyticsData();
  });

  // Realtime Handlers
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

  // Derived Indicators
  const activeCounters = useMemo(
    () => counters.filter((c) => c.currentSession && c.currentSession.isActive),
    [counters]
  );
  const activeServices = useMemo(() => services.filter((s) => s.isActive), [services]);

  const totalWaitingCount = useMemo(() => {
    return predictions.reduce((acc, p) => acc + (p.waitingCount || 0), 0);
  }, [predictions]);

  const predictionMap = useMemo(() => {
    const map = new Map<string, PredictionSummaryDTO>();
    predictions.forEach((p) => map.set(p.serviceId, p));
    return map;
  }, [predictions]);

  // Hourly Chart Calculation
  const hourlyChartData = useMemo(() => {
    const hours = Array.from({ length: 12 }, (_, i) => i + 8);
    const snapshotMap = new Map<number, FootfallSnapshotDTO>();
    snapshots.forEach((s) => {
      snapshotMap.set(s.hourOfDay, s);
      snapshotMap.set(new Date(s.timestamp).getHours(), s);
    });

    const data = hours.map((hour) => {
      const snap = snapshotMap.get(hour);
      const label = `${hour % 12 === 0 ? 12 : hour % 12} ${hour < 12 ? 'AM' : 'PM'}`;
      const countIn = snap?.countIn ?? 0;
      const netOccupancy = snap?.netOccupancy ?? 0;
      return {
        hour,
        label,
        countIn,
        netOccupancy,
      };
    });

    const maxCountIn = Math.max(1, ...data.map((d) => d.countIn));
    return { data, maxCountIn };
  }, [snapshots]);

  if (isLoading) {
    return <LoadingState message="Loading Centre SLA & Operations Analytics..." />;
  }

  if (error) {
    return (
      <ErrorState
        title="Unable to Load Analytics"
        message={error}
        onRetry={() => fetchAnalyticsData(true)}
      />
    );
  }

  return (
    <div className="mx-auto max-w-[1500px] space-y-8">
      {/* 1. Page Header */}
      <section className="grid overflow-hidden border border-[var(--line-strong)] bg-[var(--surface-raised)] lg:grid-cols-[1fr_auto]">
        <div className="p-6 sm:p-8 lg:p-10">
          <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--ink-soft)]">Performance / service centre</span>
          <h1 className="mt-3 text-4xl font-black tracking-[-0.05em] text-[var(--ink)] sm:text-5xl">Queue and SLA analytics</h1>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[var(--ink-soft)]">
            Operational throughput benchmarks, service resolution times, and hourly citizen footfall trends
          </p>
        </div>

        <div className="flex min-w-[300px] flex-col justify-between gap-8 border-t border-[var(--line-strong)] bg-[var(--sky)] p-6 lg:border-l lg:border-t-0 lg:p-8">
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
              {isSocketConnected ? 'Live stream active' : liveState === 'reconnecting' ? 'Reconnecting...' : 'Offline'}
            </span>
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => fetchAnalyticsData(true)}
            disabled={isRefreshing}
            className="text-xs font-bold"
          >
            <span className="inline-flex items-center gap-2"><ArrowClockwise size={15} />{isRefreshing ? 'Refreshing...' : 'Refresh data'}</span>
          </Button>
        </div>
      </section>

      {/* 2. Top Metric KPI Grid (4 Cards) */}
      <section className="grid grid-cols-2 gap-px overflow-hidden border border-[var(--line-strong)] bg-[var(--line)] lg:grid-cols-4">
        {/* Today's Citizen Influx */}
        <div className="space-y-1 bg-[var(--surface-raised)] p-5 sm:p-6">
          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 block">
            Today’s Total Influx
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-emerald-600">
            +{footfall?.todayCountIn ?? 0}
          </div>
          <p className="text-xs text-slate-500">Physical arrivals logged</p>
        </div>

        {/* Live Net Occupancy */}
        <div className="space-y-1 bg-[var(--surface-raised)] p-5 sm:p-6">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
            Net Centre Occupancy
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-[#0B1220]">
            {footfall?.currentOccupancy ?? 0}
          </div>
          <p className="text-xs text-slate-500">
            {footfall?.peakOccupancyToday ? `Peak today: ${footfall.peakOccupancyToday}` : 'Citizens inside facility'}
          </p>
        </div>

        {/* Active Desk Utilization */}
        <div className="space-y-1 bg-[var(--surface-raised)] p-5 sm:p-6">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
            Desk Utilization
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-[#0B1220]">
            {activeCounters.length}{' '}
            <span className="text-base font-normal text-slate-400">/ {counters.length}</span>
          </div>
          <p className="text-xs text-slate-500">
            {activeCounters.length > 0
              ? `${Math.round((activeCounters.length / Math.max(1, counters.length)) * 100)}% capacity active`
              : 'All desks idle'}
          </p>
        </div>

        {/* Queue Workload - Dark Navy Card */}
        <div className="space-y-1 bg-[var(--navy)] p-5 text-white sm:p-6">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
            Queue Workload
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-white">
            {totalWaitingCount}
          </div>
          <p className="text-[11px] text-slate-400">Citizens waiting in queue</p>
        </div>
      </section>

      {/* 3. Section 1: Hourly Arrival Distribution + Desk Utilization */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Hourly Distribution (7 cols) */}
        <div className="lg:col-span-7">
          <div className="bg-white rounded-2xl border border-[#0B1220]/15 shadow-2xs overflow-hidden">
            <div className="p-5 pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#0B1220] tracking-tight">Hourly Arrival Distribution</h3>
                <p className="text-xs text-slate-500 mt-0.5">Today’s citizen entry rate by operational hour</p>
              </div>
              <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                08:00 - 20:00
              </span>
            </div>

            <div className="p-5 space-y-4">
              {hourlyChartData.data.every((d) => d.countIn === 0) ? (
                <div className="py-12 text-center text-slate-400 text-xs space-y-2">
                  <ChartBar size={28} weight="duotone" className="mx-auto" />
                  <p>No hourly snapshots generated yet for today.</p>
                  <p className="text-[11px] text-slate-500">
                    Snapshots are compiled automatically as physical events are streamed from GATE-01.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {hourlyChartData.data.map((item) => {
                    const percentage = Math.round((item.countIn / hourlyChartData.maxCountIn) * 100);
                    const isPeak = item.countIn === hourlyChartData.maxCountIn && item.countIn > 0;

                    return (
                      <div key={item.hour} className="flex items-center gap-3 text-xs">
                        <span className="w-16 font-mono text-[11px] text-slate-500 shrink-0">
                          {item.label}
                        </span>

                        <div className="flex-1 h-5 bg-slate-100 rounded-lg overflow-hidden relative">
                          <div
                            className={`h-full rounded-lg transition-all duration-500 ${
                              isPeak ? 'bg-[#18B981]' : 'bg-[#0B1220]'
                            }`}
                            style={{ width: `${Math.max(item.countIn > 0 ? 6 : 0, percentage)}%` }}
                          />
                        </div>

                        <span className="w-12 text-right font-mono font-bold text-[#0B1220] shrink-0">
                          {item.countIn > 0 ? `+${item.countIn}` : '0'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#18B981]" />
                  <span>Peak influx period</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#0B1220]" />
                  <span>Standard arrivals</span>
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Physical Desk Status (5 cols) */}
        <div className="lg:col-span-5">
          <div className="bg-white rounded-2xl border border-[#0B1220]/15 shadow-2xs overflow-hidden">
            <div className="p-5 pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#0B1220] tracking-tight">Counter Utilization</h3>
                <p className="text-xs text-slate-500 mt-0.5">Physical desk shift occupancy</p>
              </div>
              <span className="text-[11px] font-mono font-bold text-slate-500">
                {activeCounters.length} Active
              </span>
            </div>

            <div className="p-5 space-y-2.5">
              {counters.map((counter) => {
                const session = counter.currentSession;
                const isShiftOpen = Boolean(session?.isActive);
                const operatorName = getCleanOperatorName(session?.user);

                return (
                  <div
                    key={counter.id}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-3 text-xs transition ${
                      isShiftOpen
                        ? 'bg-emerald-50/40 border-emerald-300/80'
                        : 'bg-slate-50/70 border-slate-200/90'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-[#0B1220]">
                          Desk {String(counter.counterNumber).padStart(2, '0')}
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
          </div>
        </div>
      </div>

      {/* 4. Section 2: Department Facilitation & SLA Benchmark Table */}
      <div className="bg-white rounded-2xl border border-[#0B1220]/15 shadow-2xs overflow-hidden">
        <div className="p-5 pb-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[#0B1220] tracking-tight">
              Department Facilitation & SLA Benchmarks
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Target duration SLAs, live queue backlog, and estimated resolution times by public service
            </p>
          </div>

          <Badge variant="neutral" size="sm">
            {activeServices.length} Active Services
          </Badge>
        </div>

        <div className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50/75 border-b border-slate-200/80 text-[10px] uppercase font-bold text-slate-500 tracking-wider">
                  <th className="py-3 px-4">Prefix</th>
                  <th className="py-3 px-4">Service Department</th>
                  <th className="py-3 px-4 text-center">Duration SLA</th>
                  <th className="py-3 px-4 text-center">Waiting Depth</th>
                  <th className="py-3 px-4 text-center">Estimated Wait</th>
                  <th className="py-3 px-4 text-right">Congestion Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeServices.map((service) => {
                  const pred = predictionMap.get(service.id);
                  const waiting = pred?.waitingCount ?? 0;
                  const waitSecs = pred?.predictedWaitSeconds ?? null;
                  const demand = pred?.demandLevel ?? DemandLevel.LOW;

                  return (
                    <tr key={service.id} className="hover:bg-slate-50/60 transition">
                      {/* Prefix */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="px-2.5 py-1 rounded-md bg-[#0B1220] font-mono font-bold text-white text-[11px] tracking-wider">
                          {service.prefix}
                        </span>
                      </td>

                      {/* Name & Code */}
                      <td className="py-3 px-4">
                        <div className="font-bold text-[#0B1220]">{service.name}</div>
                        <span className="font-mono text-[10px] text-slate-400">Code: {service.code}</span>
                      </td>

                      {/* SLA */}
                      <td className="py-3 px-4 text-center font-mono font-medium text-slate-700 whitespace-nowrap">
                        ~{service.avgDurationMinutes} mins
                      </td>

                      {/* Waiting Depth */}
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <span className="font-mono font-black text-[#0B1220] text-sm">
                          {waiting}
                        </span>
                      </td>

                      {/* Estimated Wait */}
                      <td className="py-3 px-4 text-center font-mono text-slate-700 whitespace-nowrap">
                        {formatDuration(waitSecs)}
                      </td>

                      {/* Congestion */}
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <Badge variant={getDemandBadgeVariant(demand)} size="sm">
                          {demand}
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
