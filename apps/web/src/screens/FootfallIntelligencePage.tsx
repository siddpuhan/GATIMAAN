import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '@clerk/clerk-react';
import {
  FootfallSummaryDTO,
  FootfallSnapshotDTO,
  FootfallEventWithDeviceDTO,
  FootfallEventType,
} from '@gatimaan/shared';
import { Button } from '../components/ui/Button.js';
import { Badge } from '../components/ui/Badge.js';
import { LoadingState, ErrorState } from '../components/ui/FeedbackStates.js';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000';

function getRelativeTime(timestamp: string | Date | null | undefined): string {
  if (!timestamp) return 'Never';
  const date = new Date(timestamp);
  const now = new Date();
  const diffSec = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 1000));

  if (diffSec < 5) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatExactTime(timestamp: string | Date | null | undefined): string {
  if (!timestamp) return '—';
  const date = new Date(timestamp);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}


export function FootfallIntelligencePage() {
  const { isLoaded, isSignedIn, getToken } = useAuth();

  // State
  const [summary, setSummary] = useState<FootfallSummaryDTO | null>(null);
  const [snapshots, setSnapshots] = useState<FootfallSnapshotDTO[]>([]);
  const [events, setEvents] = useState<FootfallEventWithDeviceDTO[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);


  // Primary Data Fetcher
  const fetchFootfallData = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) setIsRefreshing(true);
    if (!isLoaded) return;
    try {
      const token = await getToken();
      const headers: Record<string, string> = {};
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const [summaryRes, snapshotsRes, eventsRes] = await Promise.all([
        fetch(`${API_BASE}/api/footfall/current`, { headers }),
        fetch(`${API_BASE}/api/footfall/snapshots`, { headers }),
        fetch(`${API_BASE}/api/footfall/events?limit=30`, { headers }),
      ]);

      if (!summaryRes.ok) {
        throw new Error(`Failed to load footfall summary (${summaryRes.status})`);
      }

      const summaryData: FootfallSummaryDTO = await summaryRes.json();
      setSummary(summaryData);

      if (snapshotsRes.ok) {
        const snapshotsData: FootfallSnapshotDTO[] = await snapshotsRes.json();
        setSnapshots(snapshotsData);
      }

      if (eventsRes.ok) {
        const eventsData: FootfallEventWithDeviceDTO[] = await eventsRes.json();
        setEvents(eventsData);
      }


      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load footfall data');
    } finally {
      setIsLoading(false);
      if (isManualRefresh) setIsRefreshing(false);
    }
  }, [isLoaded, getToken]);

  useEffect(() => {
    if (isLoaded && isSignedIn) {
      void fetchFootfallData();
    }
  }, [isLoaded, isSignedIn, fetchFootfallData]);


  // Hourly Chart Data Preparation
  const hourlyChartData = useMemo(() => {
    // Generate buckets from 08:00 to 19:00 operational window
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


  if (!isLoaded || isLoading) {
    return <LoadingState message="Loading Footfall Intelligence Telemetry..." />;
  }

  if (error) {
    return (
      <ErrorState
        title="Failed to Load Footfall Data"
        message={error}
        onRetry={() => fetchFootfallData(true)}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* 1. Header & Live Indicator */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-1">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1220] tracking-tight">Footfall Intelligence</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Recorded occupancy metrics and hourly arrival trends
          </p>
        </div>

        <div className="flex items-center gap-2">

          <Button
            variant="secondary"
            size="sm"
            onClick={() => fetchFootfallData(true)}
            disabled={isRefreshing}
            className="text-xs font-bold"
          >
            {isRefreshing ? 'Refreshing…' : '⟳ Refresh'}
          </Button>
        </div>
      </div>


      {/* 3. Core KPI Telemetry Grid (5 Cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-3 gap-3.5">
        {/* Current Occupancy */}
        <div className="p-4 bg-white rounded-2xl border border-[#0B1220]/15 shadow-2xs space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
            Current Occupancy
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-[#0B1220]">
            {summary?.currentOccupancy ?? 0}
          </div>
          <p className="text-xs text-slate-500">
            {summary?.peakOccupancyToday ? `Peak today: ${summary.peakOccupancyToday}` : 'Citizens currently inside'}
          </p>
        </div>

        {/* Total Entries Today */}
        <div className="p-4 bg-white rounded-2xl border border-[#0B1220]/15 shadow-2xs space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 block">
            Today’s Total Entries
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-emerald-600">
            +{summary?.todayCountIn ?? 0}
          </div>
          <p className="text-xs text-slate-500">Entries recorded today</p>
        </div>

        {/* Peak Occupancy */}
        <div className="p-4 bg-white rounded-2xl border border-[#0B1220]/15 shadow-2xs space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
            Peak Capacity Today
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-[#0B1220]">
            {summary?.peakOccupancyToday ?? 0}
          </div>
          <p className="text-xs text-slate-500">Highest concurrent volume</p>
        </div>

      </div>

      {/* 4. Section: Hourly Arrival Trends + Hardware Device Status */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Hourly Distribution (7 cols) */}
        <div className="lg:col-span-12">
          <div className="bg-white rounded-2xl border border-[#0B1220]/15 shadow-2xs overflow-hidden">
            <div className="p-5 pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#0B1220] tracking-tight">Hourly Arrival Distribution</h3>
                <p className="text-xs text-slate-500 mt-0.5">Today’s citizen influx grouped into hourly operational windows</p>
              </div>
              <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                08:00 – 20:00
              </span>
            </div>

            <div className="p-5 space-y-4">
              {hourlyChartData.data.every((d) => d.countIn === 0) ? (
                <div className="py-12 text-center text-slate-400 text-xs space-y-2">
                  <span className="text-2xl block">📊</span>
                  <p>No hourly snapshots generated yet for today.</p>
                  <p className="text-[11px] text-slate-500">
                    No hourly snapshots are available for today.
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
                  <span>Peak arrival window</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#0B1220]" />
                  <span>Standard arrivals</span>
                </span>
              </div>
            </div>
          </div>
        </div>

      </div>

      {/* 5. Recorded Footfall Events Feed */}
      <div className="bg-white rounded-2xl border border-[#0B1220]/15 shadow-2xs overflow-hidden">
        <div className="p-5 pb-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[#0B1220] tracking-tight">Recorded Footfall Events</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Chronological log of recorded footfall events
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant="neutral" size="sm">
              {events.length} Events Logged
            </Badge>
          </div>
        </div>

        <div className="p-0">
          {events.length === 0 ? (
            <div className="p-12 text-center text-slate-400 text-xs space-y-2">
              <span className="text-2xl block">🚶</span>
              <p className="font-medium text-slate-600">No footfall events recorded yet today.</p>
              <p className="text-[11px] text-slate-400">
                No recorded footfall events are available.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50/75 border-b border-slate-200/80 text-[10px] uppercase font-bold text-slate-500 tracking-wider">
                    <th className="py-3 px-4">Time</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Device & Gate</th>
                    <th className="py-3 px-4">Sensor Source</th>
                    <th className="py-3 px-4">Client Event ID</th>
                    <th className="py-3 px-4 text-right">Age</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {events.map((ev) => {
                    const deviceName = ev.device?.name || ev.deviceId;

                    return (
                      <tr
                        key={ev.id || ev.clientEventId}
                        className="transition-colors duration-500 hover:bg-slate-50/60"
                      >
                        {/* Time */}
                        <td className="py-3 px-4 font-mono font-medium text-slate-700 whitespace-nowrap">
                          {formatExactTime(ev.occurredAt)}
                        </td>

                        {/* Event Type */}
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                              ev.eventType === FootfallEventType.IN
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                : 'bg-slate-100 text-slate-800 border border-slate-200'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                ev.eventType === FootfallEventType.IN ? 'bg-[#18B981]' : 'bg-slate-500'
                              }`}
                            />
                            {ev.eventType === FootfallEventType.IN ? 'ENTRY' : ev.eventType}
                          </span>
                        </td>

                        {/* Device */}
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-semibold text-[#0B1220]">{deviceName}</div>
                          <span className="font-mono text-[10px] text-slate-400">{ev.deviceId}</span>
                        </td>

                        {/* Sensor Source */}
                        <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                          <span className="font-mono bg-slate-100 px-1.5 py-0.5 rounded text-[11px] text-slate-700">
                            {(ev.metadata?.sensor as string) || 'Unknown'}
                          </span>
                          <span className="text-slate-400 text-[11px] ml-1.5">
                            ({(ev.metadata?.source as string) || 'unknown'})
                          </span>
                        </td>

                        {/* Client Event ID */}
                        <td className="py-3 px-4 font-mono text-[11px] text-slate-400 truncate max-w-[180px]">
                          {ev.clientEventId}
                        </td>

                        {/* Relative Age */}
                        <td className="py-3 px-4 font-mono text-slate-500 text-right whitespace-nowrap">
                          {getRelativeTime(ev.occurredAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
