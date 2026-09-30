import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useAuth } from '@clerk/nextjs';
import {
  FootfallSummaryDTO,
  FootfallSnapshotDTO,
  FootfallEventWithDeviceDTO,
  DeviceDTO,
  DeviceType,
  FootfallUpdatedPayload,
  FootfallEventType,
} from '@gatimaan/shared';
import { useFootfallSubscription } from '../hooks/useRealtime.js';
import { useSocketConnection, useOnSocketReconnect } from '../hooks/useSocketConnection.js';
import { Button } from '../components/ui/Button.js';
import { Badge } from '../components/ui/Badge.js';
import { LoadingState, ErrorState } from '../components/ui/FeedbackStates.js';
import { ArrowClockwise, Broadcast, ChartBar, PersonSimpleWalk } from '@phosphor-icons/react';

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
  if (!timestamp) return '-';
  const date = new Date(timestamp);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function getDeviceHealthStatus(lastSeenAt: string | Date | null | undefined, isActive = true): {
  isOnline: boolean;
  label: string;
  dotColor: string;
  badgeBg: string;
  textColor: string;
} {
  if (!isActive) {
    return {
      isOnline: false,
      label: 'Deactivated',
      dotColor: 'bg-rose-500',
      badgeBg: 'bg-rose-50 border-rose-200',
      textColor: 'text-rose-800',
    };
  }

  if (!lastSeenAt) {
    return {
      isOnline: false,
      label: 'Standby · No telemetry today',
      dotColor: 'bg-slate-400',
      badgeBg: 'bg-slate-100 border-slate-200',
      textColor: 'text-slate-600',
    };
  }

  const date = new Date(lastSeenAt);
  const now = new Date();
  const diffSec = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 1000));

  if (diffSec <= 120) {
    return {
      isOnline: true,
      label: `Online · Seen ${diffSec < 5 ? 'just now' : `${diffSec}s ago`}`,
      dotColor: 'bg-[#18B981]',
      badgeBg: 'bg-emerald-50 border-emerald-200',
      textColor: 'text-emerald-800',
    };
  } else if (diffSec < 3600) {
    const mins = Math.floor(diffSec / 60);
    return {
      isOnline: false,
      label: `Standby · Seen ${mins}m ago`,
      dotColor: 'bg-amber-500',
      badgeBg: 'bg-amber-50 border-amber-200',
      textColor: 'text-amber-800',
    };
  } else {
    const hours = Math.floor(diffSec / 3600);
    return {
      isOnline: false,
      label: `Offline · Seen ${hours}h ago`,
      dotColor: 'bg-slate-400',
      badgeBg: 'bg-slate-100 border-slate-200',
      textColor: 'text-slate-600',
    };
  }
}

export function FootfallIntelligencePage() {
  const { isLoaded, isSignedIn, getToken } = useAuth();

  // State
  const [summary, setSummary] = useState<FootfallSummaryDTO | null>(null);
  const [snapshots, setSnapshots] = useState<FootfallSnapshotDTO[]>([]);
  const [events, setEvents] = useState<FootfallEventWithDeviceDTO[]>([]);
  const [devices, setDevices] = useState<DeviceDTO[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastEventFlashId, setLastEventFlashId] = useState<string | null>(null);

  // Motion Detection State
  const [motionDetected, setMotionDetected] = useState(false);
  const [lastMotionTime, setLastMotionTime] = useState<string | null>(null);
  const [lastMotionEvent, setLastMotionEvent] = useState<FootfallUpdatedPayload | null>(null);
  const motionTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Clear pending motion reset timeout on component unmount
  useEffect(() => {
    return () => {
      if (motionTimeoutRef.current) {
        clearTimeout(motionTimeoutRef.current);
      }
    };
  }, []);

  // Realtime Connection
  const { liveState, connected: isSocketConnected } = useSocketConnection();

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

      const [summaryRes, snapshotsRes, eventsRes, devicesRes] = await Promise.all([
        fetch(`${API_BASE}/api/footfall/current`, { headers }),
        fetch(`${API_BASE}/api/footfall/snapshots`, { headers }),
        fetch(`${API_BASE}/api/footfall/events?limit=30`, { headers }),
        fetch(`${API_BASE}/api/footfall/devices`, { headers }),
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

      if (devicesRes.ok) {
        const devicesData: DeviceDTO[] = await devicesRes.json();
        setDevices(devicesData);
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

  // Reconnection Auto-Recovery
  useOnSocketReconnect(() => {
    void fetchFootfallData();
  });

  // Realtime Ingestion Handler (Live Hardware Push)
  const handleFootfallUpdated = useCallback(
    (payload: FootfallUpdatedPayload) => {
      // 1. Motion detection trigger on physical IN footfall event
      if (payload.eventType === FootfallEventType.IN) {
        setMotionDetected(true);
        setLastMotionTime(payload.timestamp || new Date().toISOString());
        setLastMotionEvent(payload);

        if (motionTimeoutRef.current) {
          clearTimeout(motionTimeoutRef.current);
        }

        // Return indicator to SENSOR READY after 2.5 seconds of inactivity
        motionTimeoutRef.current = setTimeout(() => {
          setMotionDetected(false);
        }, 2500);
      }

      // 2. Update live summary metrics
      setSummary((prev) => {
        if (!prev) {
          return {
            currentOccupancy: payload.currentOccupancy,
            todayCountIn: payload.eventType === FootfallEventType.IN ? 1 : 0,
            todayCountOut: payload.eventType === FootfallEventType.OUT ? 1 : 0,
            peakOccupancyToday: payload.currentOccupancy,
            lastEventAt: payload.timestamp,
          };
        }
        return {
          ...prev,
          currentOccupancy: payload.currentOccupancy,
          todayCountIn: payload.eventType === FootfallEventType.IN ? prev.todayCountIn + 1 : prev.todayCountIn,
          todayCountOut: payload.eventType === FootfallEventType.OUT ? prev.todayCountOut + 1 : prev.todayCountOut,
          peakOccupancyToday: Math.max(prev.peakOccupancyToday, payload.currentOccupancy),
          lastEventAt: payload.timestamp,
        };
      });

      // 3. Prepend event to live feed
      const tempId = `live-${Date.now()}`;
      setLastEventFlashId(tempId);
      setTimeout(() => setLastEventFlashId(null), 2500);

      setEvents((prev) => {
        const newEvent: FootfallEventWithDeviceDTO = {
          id: tempId,
          deviceId: payload.gateId,
          clientEventId: `live-${Date.now()}`,
          eventType: payload.eventType,
          occurredAt: payload.timestamp,
          metadata: {
            sensor: 'HC-SR04',
            source: 'arduino-uno',
          },
          createdAt: payload.timestamp,
          device: {
            id: payload.gateId,
            deviceId: payload.gateId,
            name: payload.gateId === 'GATE-01' ? 'Main Entry Gate 1' : payload.gateId,
            location: 'Ground Floor Entry',
            deviceType: DeviceType.GATE,
            isActive: true,
            lastSeenAt: payload.timestamp,
          },
        };
        return [newEvent, ...prev.slice(0, 49)];
      });

      // 4. Update device lastSeenAt
      setDevices((prev) =>
        prev.map((d) => (d.deviceId === payload.gateId ? { ...d, lastSeenAt: payload.timestamp } : d))
      );
    },
    []
  );

  useFootfallSubscription(handleFootfallUpdated);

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

  // Primary IoT Gate
  const primaryGate = useMemo(() => {
    return devices.find((d) => d.deviceId === 'GATE-01') || devices[0] || null;
  }, [devices]);

  const gateHealth = useMemo(() => {
    return getDeviceHealthStatus(
      primaryGate?.lastSeenAt || summary?.lastEventAt,
      primaryGate?.isActive ?? true
    );
  }, [primaryGate, summary?.lastEventAt]);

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
    <div className="mx-auto max-w-[1500px] space-y-8">
      {/* 1. Header & Live Indicator */}
      <section className="grid overflow-hidden border border-[var(--line-strong)] bg-[var(--surface-raised)] lg:grid-cols-[1fr_auto]">
        <div className="p-6 sm:p-8 lg:p-10">
          <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--ink-soft)]">IoT / physical centre</span>
          <h1 className="mt-3 text-4xl font-black tracking-[-0.05em] text-[var(--ink)] sm:text-5xl">Footfall intelligence</h1>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[var(--ink-soft)]">
            Physical IoT gate telemetry, real-time occupancy metrics, and hourly arrival trends
          </p>
        </div>

        <div className="flex min-w-[320px] flex-col justify-between gap-8 border-t border-[var(--line-strong)] bg-[var(--accent)] p-6 text-[var(--accent-ink)] lg:border-l lg:border-t-0 lg:p-8">
          {/* Socket Connection Pill */}
          <div className="inline-flex w-fit items-center gap-2 rounded-full border border-current/20 px-3 py-1.5 text-xs font-bold">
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
            onClick={() => fetchFootfallData(true)}
            disabled={isRefreshing}
            className="text-xs font-bold"
          >
            <span className="inline-flex items-center gap-2"><ArrowClockwise size={15} />{isRefreshing ? 'Refreshing...' : 'Refresh telemetry'}</span>
          </Button>
        </div>
      </section>

      {/* 2. Hardware Notice Banner */}
      <div className="flex items-start gap-3 border border-slate-800 bg-[var(--navy)] p-5 text-xs text-slate-200">
        <Broadcast size={20} weight="duotone" className="shrink-0 text-[var(--accent)]" />
        <div className="space-y-0.5">
          <span className="block font-bold text-white">Physical IoT hardware status / entry-only prototype</span>
          <p className="text-slate-300 leading-relaxed text-[11px]">
            The active hardware unit consists of an <strong>Arduino UNO</strong> and an <strong>HC-SR04 Ultrasonic Distance Sensor</strong> deployed at <strong>Main Entry Gate 1 (GATE-01)</strong>. Telemetry reliably records incoming footfall events (<code>ENTRY to IN</code>). Bidirectional exit tracking requires dual-sensor placement and is marked as entry-only for this deployment.
          </p>
        </div>
      </div>

      {/* 3. Core KPI Telemetry Grid (5 Cards) */}
      <section className="grid grid-cols-2 gap-px overflow-hidden border border-[var(--line-strong)] bg-[var(--line)] md:grid-cols-3 lg:grid-cols-5">
        {/* Current Occupancy */}
        <div className="space-y-1 bg-[var(--surface-raised)] p-5 sm:p-6">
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
        <div className="space-y-1 bg-[var(--surface-raised)] p-5 sm:p-6">
          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 block">
            Today’s Total Entries
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-emerald-600">
            +{summary?.todayCountIn ?? 0}
          </div>
          <p className="text-xs text-slate-500">Recorded by Gate 1 sensor</p>
        </div>

        {/* Peak Occupancy */}
        <div className="space-y-1 bg-[var(--surface-raised)] p-5 sm:p-6">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
            Peak Capacity Today
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-[#0B1220]">
            {summary?.peakOccupancyToday ?? 0}
          </div>
          <p className="text-xs text-slate-500">Highest concurrent volume</p>
        </div>

        {/* IoT Gate Telemetry - Dark Navy Card */}
        <div className="space-y-1 bg-[var(--navy)] p-5 text-white sm:p-6">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
            IoT Gate 1 Status
          </span>
          <div className="text-xl sm:text-2xl font-black tracking-tight text-white flex items-center gap-2">
            <span className={`w-2.5 h-2.5 rounded-full ${gateHealth.dotColor} ${gateHealth.isOnline ? 'animate-pulse' : ''}`} />
            <span>{gateHealth.isOnline ? 'Online' : 'Standby'}</span>
          </div>
          <p className="text-[11px] text-slate-400 truncate">
            {summary?.lastEventAt ? `Last pulse: ${getRelativeTime(summary.lastEventAt)}` : 'No events today'}
          </p>
        </div>

        {/* Real-Time Motion Detection Indicator Card */}
        <div
          className={`relative col-span-2 flex flex-col justify-between space-y-1 overflow-hidden p-5 transition-all duration-300 md:col-span-1 sm:p-6 ${
            motionDetected
              ? 'bg-emerald-950 text-white border-[#10B981] shadow-emerald-950/40 ring-2 ring-[#10B981]/60'
              : 'bg-[var(--surface-raised)] text-[var(--ink)]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span
              className={`text-[11px] font-bold uppercase tracking-wider block ${
                motionDetected ? 'text-emerald-400' : 'text-slate-400'
              }`}
            >
              Live Sensor
            </span>
            <span
              className={`text-[10px] font-mono px-1.5 py-0.5 rounded font-bold ${
                motionDetected
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {lastMotionEvent?.gateId || primaryGate?.deviceId || 'GATE-01'}
            </span>
          </div>

          <div className="text-lg sm:text-xl font-black tracking-tight flex items-center gap-2 pt-0.5">
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                motionDetected
                  ? 'bg-[#10B981] animate-pulse shadow-sm shadow-[#10B981]'
                  : 'bg-blue-500'
              }`}
            />
            <span className={motionDetected ? 'text-emerald-300' : 'text-[#0B1220]'}>
              {motionDetected ? 'MOTION DETECTED' : 'SENSOR READY'}
            </span>
          </div>

          <div className="pt-0.5 space-y-0.5">
            <p className={`text-xs truncate font-semibold ${motionDetected ? 'text-emerald-100' : 'text-slate-700'}`}>
              {lastMotionEvent?.gateId === 'GATE-01' || (!lastMotionEvent && (primaryGate?.deviceId === 'GATE-01' || !primaryGate))
                ? 'Main Entry Gate 1'
                : primaryGate?.name || 'Main Entry Gate 1'}
            </p>
            <p className={`text-[11px] truncate ${motionDetected ? 'text-emerald-300 font-medium' : 'text-slate-500'}`}>
              {motionDetected
                ? `Detected ${getRelativeTime(lastMotionTime)} · ENTRY recorded`
                : 'Waiting for entry...'}
            </p>
          </div>
        </div>
      </section>

      {/* 4. Section: Hourly Arrival Trends + Hardware Device Status */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Hourly Distribution (7 cols) */}
        <div className="lg:col-span-7">
          <div className="bg-white rounded-2xl border border-[#0B1220]/15 shadow-2xs overflow-hidden">
            <div className="p-5 pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#0B1220] tracking-tight">Hourly Arrival Distribution</h3>
                <p className="text-xs text-slate-500 mt-0.5">Today’s citizen influx grouped into hourly operational windows</p>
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

        {/* Hardware Device Telemetry Card (5 cols) */}
        <div className="lg:col-span-5">
          <div className="bg-white rounded-2xl border border-[#0B1220]/15 shadow-2xs overflow-hidden">
            <div className="p-5 pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#0B1220] tracking-tight">IoT Hardware Telemetry</h3>
                <p className="text-xs text-slate-500 mt-0.5">Physical device status and gateway health</p>
              </div>
              <span className="text-[11px] font-mono font-bold text-slate-500">GATE-01</span>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              {/* Primary Gate Summary Box */}
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200/90 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="font-bold text-[#0B1220] text-sm">
                      {primaryGate?.name || 'Main Entry Gate 1'}
                    </h4>
                    <span className="text-[11px] text-slate-500 block">
                      Location: {primaryGate?.location || 'Ground Floor Entry'}
                    </span>
                  </div>

                  <div className={`px-2.5 py-1 rounded-full border text-[11px] font-semibold flex items-center gap-1.5 ${gateHealth.badgeBg} ${gateHealth.textColor}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${gateHealth.dotColor} ${gateHealth.isOnline ? 'animate-pulse' : ''}`} />
                    <span>{gateHealth.isOnline ? 'Online' : 'Standby'}</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200/70 text-[11px]">
                  <div>
                    <span className="text-slate-400 block font-medium">Device Identifier</span>
                    <span className="font-mono font-bold text-[#0B1220]">
                      {primaryGate?.deviceId || 'GATE-01'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block font-medium">Hardware Class</span>
                    <span className="font-medium text-slate-700">Arduino Uno + HC-SR04</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block font-medium">Last Physical Ping</span>
                    <span className="font-mono font-medium text-slate-700">
                      {formatExactTime(primaryGate?.lastSeenAt || summary?.lastEventAt)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block font-medium">Live Motion Sensor</span>
                    <span className={`font-semibold flex items-center gap-1.5 ${motionDetected ? 'text-emerald-700' : 'text-blue-700'}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${motionDetected ? 'bg-[#18B981] animate-ping' : 'bg-blue-500'}`} />
                      {motionDetected ? 'MOTION DETECTED' : 'SENSOR READY'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Protocol Spec */}
              <div className="p-3 bg-slate-900 text-slate-300 rounded-xl border border-slate-800 space-y-1 font-mono text-[11px]">
                <span className="text-slate-400 font-bold block">Gateway Endpoint Contract</span>
                <p className="text-white text-xs">POST /api/iot/footfall</p>
                <p className="text-slate-400 text-[10px]">
                  Auth: SHA-256 (x-device-id, x-device-key) · Idempotent UUID
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 5. Live Physical Event Stream Feed */}
      <div className="bg-white rounded-2xl border border-[#0B1220]/15 shadow-2xs overflow-hidden">
        <div className="p-5 pb-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[#0B1220] tracking-tight">Live Physical Event Stream</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Chronological log of real-time footfall arrivals captured by the ultrasonic gate prototype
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
              <PersonSimpleWalk size={28} weight="duotone" className="mx-auto" />
              <p className="font-medium text-slate-600">No footfall events recorded yet today.</p>
              <p className="text-[11px] text-slate-400">
                Trigger the HC-SR04 ultrasonic sensor at Gate 1 to generate a live ENTRY event.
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
                    const isFlashing = ev.id === lastEventFlashId;
                    const deviceName = ev.device?.name || (ev.deviceId === 'GATE-01' ? 'Main Entry Gate 1' : ev.deviceId);

                    return (
                      <tr
                        key={ev.id || ev.clientEventId}
                        className={`transition-colors duration-500 ${
                          isFlashing ? 'bg-emerald-100/60 font-medium' : 'hover:bg-slate-50/60'
                        }`}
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
                            {(ev.metadata?.sensor as string) || 'HC-SR04'}
                          </span>
                          <span className="text-slate-400 text-[11px] ml-1.5">
                            ({(ev.metadata?.source as string) || 'arduino-uno'})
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
