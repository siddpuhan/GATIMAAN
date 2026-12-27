import {
  DeviceType,
  FootfallEventType,
  FootfallEventWithDeviceDTO,
  FootfallSummaryDTO,
  FootfallSnapshotDTO,
} from '@gatimaan/shared';
import { prisma } from '../db/client.js';

export class FootfallService {
  /**
   * Calculates the current live net occupancy for today's operating period.
   * Total IN minus Total OUT. Strictly clamped at >= 0 (never negative).
   */
  async getCurrentOccupancy(): Promise<number> {
    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);

    const [countIn, countOut] = await Promise.all([
      prisma.footfallEvent.count({
        where: {
          eventType: 'IN',
          occurredAt: { gte: startOfDay },
        },
      }),
      prisma.footfallEvent.count({
        where: {
          eventType: 'OUT',
          occurredAt: { gte: startOfDay },
        },
      }),
    ]);

    return Math.max(0, countIn - countOut);
  }

  /**
   * Retrieves summary footfall telemetry metrics for the current operational day.
   */
  async getFootfallSummary(): Promise<FootfallSummaryDTO> {
    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);

    const [eventsToday, latestEvent] = await Promise.all([
      prisma.footfallEvent.findMany({
        where: {
          occurredAt: { gte: startOfDay },
        },
        select: {
          eventType: true,
          occurredAt: true,
        },
        orderBy: { occurredAt: 'asc' },
      }),
      prisma.footfallEvent.findFirst({
        orderBy: { occurredAt: 'desc' },
        select: { occurredAt: true },
      }),
    ]);

    let countIn = 0;
    let countOut = 0;
    let runningOccupancy = 0;
    let peakOccupancy = 0;

    for (const ev of eventsToday) {
      if (ev.eventType === 'IN') {
        countIn++;
        runningOccupancy++;
      } else if (ev.eventType === 'OUT') {
        countOut++;
        runningOccupancy = Math.max(0, runningOccupancy - 1);
      }
      if (runningOccupancy > peakOccupancy) {
        peakOccupancy = runningOccupancy;
      }
    }

    return {
      currentOccupancy: Math.max(0, countIn - countOut),
      todayCountIn: countIn,
      todayCountOut: countOut,
      peakOccupancyToday: peakOccupancy,
      lastEventAt: latestEvent?.occurredAt || null,
    };
  }

  /**
   * Generates or updates an hourly FootfallSnapshot record.
   */
  async generateSnapshot(targetDate = new Date()): Promise<FootfallSnapshotDTO> {
    const startOfHour = new Date(targetDate);
    startOfHour.setUTCMinutes(0, 0, 0);
    const endOfHour = new Date(startOfHour);
    endOfHour.setUTCHours(endOfHour.getUTCHours() + 1);

    const [countIn, countOut] = await Promise.all([
      prisma.footfallEvent.count({
        where: {
          eventType: 'IN',
          occurredAt: { gte: startOfHour, lt: endOfHour },
        },
      }),
      prisma.footfallEvent.count({
        where: {
          eventType: 'OUT',
          occurredAt: { gte: startOfHour, lt: endOfHour },
        },
      }),
    ]);

    const netOccupancy = Math.max(0, countIn - countOut);

    // Find existing snapshot for this hour bucket or create a new one
    const existing = await prisma.footfallSnapshot.findFirst({
      where: {
        timestamp: startOfHour,
      },
    });

    let snapshot;
    if (existing) {
      snapshot = await prisma.footfallSnapshot.update({
        where: { id: existing.id },
        data: {
          countIn,
          countOut,
          netOccupancy,
        },
      });
    } else {
      snapshot = await prisma.footfallSnapshot.create({
        data: {
          timestamp: startOfHour,
          hourOfDay: startOfHour.getUTCHours(),
          dayOfWeek: startOfHour.getUTCDay(),
          countIn,
          countOut,
          netOccupancy,
        },
      });
    }

    return {
      id: snapshot.id,
      timestamp: snapshot.timestamp,
      hourOfDay: snapshot.hourOfDay,
      dayOfWeek: snapshot.dayOfWeek,
      countIn: snapshot.countIn,
      countOut: snapshot.countOut,
      netOccupancy: snapshot.netOccupancy,
      createdAt: snapshot.createdAt,
    };
  }

  /**
   * Lists historical footfall snapshots.
   */
  async listSnapshots(dateStr?: string): Promise<FootfallSnapshotDTO[]> {
    // Compile current hour snapshot if querying current/today telemetry
    try {
      if (!dateStr) {
        await this.generateSnapshot(new Date());
      }
    } catch {
      // Non-blocking compilation
    }

    let whereClause = {};

    if (dateStr) {
      const startOfDay = new Date(`${dateStr}T00:00:00.000Z`);
      const endOfDay = new Date(`${dateStr}T23:59:59.999Z`);
      whereClause = {
        timestamp: {
          gte: startOfDay,
          lte: endOfDay,
        },
      };
    }

    const snapshots = await prisma.footfallSnapshot.findMany({
      where: whereClause,
      orderBy: { timestamp: 'desc' },
      take: 100,
    });

    return snapshots.map((s) => ({
      id: s.id,
      timestamp: s.timestamp,
      hourOfDay: s.hourOfDay,
      dayOfWeek: s.dayOfWeek,
      countIn: s.countIn,
      countOut: s.countOut,
      netOccupancy: s.netOccupancy,
      createdAt: s.createdAt,
    }));
  }

  /**
   * Lists recent live footfall events with associated device details.
   */
  async listRecentEvents(limit = 20): Promise<FootfallEventWithDeviceDTO[]> {
    const events = await prisma.footfallEvent.findMany({
      take: limit,
      orderBy: { occurredAt: 'desc' },
      include: {
        device: {
          select: {
            id: true,
            deviceId: true,
            name: true,
            location: true,
            deviceType: true,
            isActive: true,
            lastSeenAt: true,
          },
        },
      },
    });

    return events.map((e) => ({
      id: e.id,
      deviceId: e.deviceId,
      clientEventId: e.clientEventId,
      eventType: e.eventType as FootfallEventType,
      occurredAt: e.occurredAt,
      metadata: e.metadata as Record<string, unknown> | null,
      createdAt: e.createdAt,
      device: e.device
        ? {
            id: e.device.id,
            deviceId: e.device.deviceId,
            name: e.device.name,
            location: e.device.location,
            deviceType: e.device.deviceType as DeviceType,
            isActive: e.device.isActive,
            lastSeenAt: e.device.lastSeenAt,
          }
        : null,
    }));
  }

}

export const footfallService = new FootfallService();

