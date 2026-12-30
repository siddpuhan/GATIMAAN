import React, { useState, useEffect, useCallback, useMemo } from 'react';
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
  NotificationJobDTO,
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


const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';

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
  const [failedJobs, setFailedJobs] = useState<NotificationJobDTO[]>([]);
  const [retryingJobId, setRetryingJobId] = useState<string | null>(null);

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

      const [servicesRes, countersRes, footfallRes, predictionsRes, failedJobsRes] = await Promise.all([
        fetch(`${API_BASE}/api/services`, { headers: authHeaders }),
        fetch(`${API_BASE}/api/counters`, { headers: authHeaders }),
        fetch(`${API_BASE}/api/footfall/current`, { headers: authHeaders }),
        fetch(`${API_BASE}/api/prediction/current`, { headers: authHeaders }),
        fetch(`${API_BASE}/api/admin/notifications/jobs?status=FAILED&limit=10`, { headers: authHeaders }),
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

      if (failedJobsRes.ok) {
        const jobsData: NotificationJobDTO[] = await failedJobsRes.json();
        setFailedJobs(jobsData);
      }
    } catch {
      // Keep silent fallback on polling failure to prevent jarring UI error alerts
    } finally {
      setIsLoading(false);
    }
  }, [getToken]);

  const handleRetryNotificationJob = useCallback(
    async (jobId: string) => {
      try {
        setRetryingJobId(jobId);
        const token = await getToken();
        if (!token) return;
        const res = await fetch(`${API_BASE}/api/admin/notifications/jobs/${jobId}/retry`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          await fetchOverviewData();
        }
      } finally {
        setRetryingJobId(null);
      }
    },
    [getToken, fetchOverviewData]
  );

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
    <div className="space-y-6">
      {/* 1. Page Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-1">
        <div>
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

      {/* 2. KPI Section (5 Cards with Navy Anchor Card) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        {/* Active Desks */}
        <div className="p-4 bg-white rounded-2xl border border-[#0B1220]/15 shadow-2xs space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
            Active Desks
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-[#0B1220]">
            {activeCounters.length} <span className="text-base font-normal text-slate-400">/ {counters.length}</span>
          </div>
          <p className="text-xs text-slate-500">
            {activeCounters.length > 0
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
            {activeServices.length} <span className="text-base font-normal text-slate-400">/ {services.length}</span>
          </div>
          <p className="text-xs text-slate-500">
            {activeServices.length} service{activeServices.length > 1 ? 's' : ''} available
          </p>
        </div>

        {/* Waiting Citizens */}
        <div className="p-4 bg-white rounded-2xl border border-[#0B1220]/15 shadow-2xs space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
            Waiting Citizens
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-[#0B1220]">
            {totalWaitingCount}
          </div>
          <p className="text-xs text-slate-500">In facilitation queue</p>
        </div>

        {/* Centre Occupancy */}
        <div className="p-4 bg-white rounded-2xl border border-[#0B1220]/15 shadow-2xs space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
            Centre Occupancy
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-[#0B1220]">
            {footfall?.currentOccupancy ?? 0}
          </div>
          <p className="text-xs text-slate-500">
            {footfall?.peakOccupancyToday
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
              {activeServices.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">No services currently active.</p>
              ) : (
                <div className="divide-y divide-slate-100 border border-[#0B1220]/10 rounded-xl overflow-hidden bg-white">
                  {activeServices.map((service) => {
                    const pred = predictionMap.get(service.id);
                    const waiting = pred?.waitingCount ?? 0;
                    const waitSecs = pred?.predictedWaitSeconds ?? null;
                    const demand = pred?.demandLevel ?? DemandLevel.LOW;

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
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Failed SMS / Email Notification Deliveries (Staff Visibility) */}
      <div className="bg-white rounded-2xl border border-[#0B1220]/15 shadow-2xs overflow-hidden">
        <div className="p-5 pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-[#0B1220] tracking-tight">
              Failed Notification Deliveries
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              SMS and email delivery failures requiring staff attention
            </p>
          </div>
          <Badge variant={failedJobs.length > 0 ? 'destructive' : 'success'}>
            {failedJobs.length} Failed
          </Badge>
        </div>
        <div className="p-5">
          {failedJobs.length === 0 ? (
            <p className="text-xs text-slate-500">All scheduled SMS and email notifications are healthy.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {failedJobs.map((job) => (
                <div key={job.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-[#0B1220]">
                        {job.ticketNumber || 'N/A'}
                      </span>
                      <Badge variant="neutral">{job.channel}</Badge>
                      <span className="text-slate-500">{job.eventType}</span>
                      {job.maskedRecipient && (
                        <span className="font-mono text-slate-600">{job.maskedRecipient}</span>
                      )}
                    </div>
                    <p className="text-rose-700 font-medium">
                      {job.lastError || 'Delivery failed'} (Attempts: {job.attempts}/{job.maxAttempts})
                    </p>
                  </div>
                  {job.maskedRecipient && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={retryingJobId === job.id}
                      onClick={() => handleRetryNotificationJob(job.id)}
                      className="text-xs shrink-0"
                    >
                      {retryingJobId === job.id ? 'Retrying...' : 'Retry Delivery'}
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
