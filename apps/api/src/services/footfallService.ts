import {
  DeviceDTO,
  DeviceType,
  FootfallEventType,
  FootfallEventWithDeviceDTO,
  IngestFootfallInput,
  IngestFootfallResponseDTO,
  BatchIngestFootfallInput,
  BatchIngestFootfallResponseDTO,
  FootfallSummaryDTO,
  FootfallSnapshotDTO,
  REALTIME_EVENTS,
} from '@gatimaan/shared';
import { and, asc, count, desc, eq, gte, lt, lte } from 'drizzle-orm';
import { drizzleDb } from '../db/client.js';
import { devices, footfallEvents, footfallSnapshots } from '../db/schema.js';
import { eventBus } from '../events/eventBus.js';

export class FootfallService {
  /**
   * Calculates the current live net occupancy for today's operating period.
   * Total IN minus Total OUT. Strictly clamped at >= 0 (never negative).
   */
  async getCurrentOccupancy(): Promise<number> {
    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);

    const [countIn, countOut] = await Promise.all([
      drizzleDb.select({ value: count() }).from(footfallEvents)
        .where(and(eq(footfallEvents.eventType, FootfallEventType.IN), gte(footfallEvents.occurredAt, startOfDay)))
        .then(([row]) => row?.value ?? 0),
      drizzleDb.select({ value: count() }).from(footfallEvents)
        .where(and(eq(footfallEvents.eventType, FootfallEventType.OUT), gte(footfallEvents.occurredAt, startOfDay)))
        .then(([row]) => row?.value ?? 0),
    ]);

    return Math.max(0, countIn - countOut);
  }

  /**
   * Ingests a single footfall event from an authorized IoT hardware device / simulator.
   * Fully idempotent: duplicate (deviceId, clientEventId) records are detected and skipped
   * without creating duplicate database rows or duplicate Socket.IO broadcasts.
   */
  async ingestEvent(
    device: DeviceDTO,
    input: IngestFootfallInput
  ): Promise<IngestFootfallResponseDTO> {
    const occurredAt = input.occurredAt ? new Date(input.occurredAt) : new Date();

    // 1. Check for existing event for idempotency
    const [existing] = await drizzleDb.select().from(footfallEvents).where(and(
      eq(footfallEvents.deviceId, device.id),
      eq(footfallEvents.clientEventId, input.clientEventId),
    )).limit(1);

    if (existing) {
      const currentOccupancy = await this.getCurrentOccupancy();
      return {
        success: true,
        eventId: existing.id,
        clientEventId: existing.clientEventId,
        eventType: existing.eventType as FootfallEventType,
        currentOccupancy,
        isDuplicate: true,
        processedAt: new Date().toISOString(),
      };
    }

    // 2. Insert new event (wrapped in try-catch in case of race-condition unique collision)
    const [created] = await drizzleDb.insert(footfallEvents).values({
          deviceId: device.id,
          clientEventId: input.clientEventId,
          eventType: input.eventType,
          occurredAt,
          metadata: input.metadata ?? undefined,
        }).onConflictDoNothing({ target: [footfallEvents.deviceId, footfallEvents.clientEventId] }).returning();
    if (!created) {
        const [duplicate] = await drizzleDb.select().from(footfallEvents).where(and(
          eq(footfallEvents.deviceId, device.id),
          eq(footfallEvents.clientEventId, input.clientEventId),
        )).limit(1);
        const currentOccupancy = await this.getCurrentOccupancy();
        return {
          success: true,
          eventId: duplicate?.id || 'duplicate',
          clientEventId: input.clientEventId,
          eventType: input.eventType,
          currentOccupancy,
          isDuplicate: true,
          processedAt: new Date().toISOString(),
        };
    }

    // 3. Compile hourly snapshot bucket for this event
    try {
      await this.generateSnapshot(occurredAt);
    } catch {
      // Non-blocking snapshot update
    }

    // 4. Compute live occupancy and emit realtime update
    const currentOccupancy = await this.getCurrentOccupancy();

    if (input.eventType === FootfallEventType.IN || input.eventType === FootfallEventType.OUT) {
      eventBus.emit(REALTIME_EVENTS.FOOTFALL_UPDATED, {
        eventType: input.eventType,
        gateId: device.deviceId,
        currentOccupancy,
        timestamp: occurredAt.toISOString(),
      });
    }

    return {
      success: true,
      eventId: created.id,
      clientEventId: created.clientEventId,
      eventType: created.eventType as FootfallEventType,
      currentOccupancy,
      isDuplicate: false,
      processedAt: new Date().toISOString(),
    };
  }

  /**
   * Ingests a batch of footfall events from a device reconnecting after offline buffering.
   * Processes all events, skips duplicates, and emits a single consolidated realtime update.
   */
  async ingestBatch(
    device: DeviceDTO,
    input: BatchIngestFootfallInput
  ): Promise<BatchIngestFootfallResponseDTO> {
    let inserted = 0;
    let duplicates = 0;
    let lastInsertedEventType: FootfallEventType | null = null;
    let lastOccurredAt: Date = new Date();

    for (const item of input.events) {
      const occurredAt = item.occurredAt ? new Date(item.occurredAt) : new Date();

      const [existing] = await drizzleDb.select({ id: footfallEvents.id }).from(footfallEvents).where(and(
        eq(footfallEvents.deviceId, device.id),
        eq(footfallEvents.clientEventId, item.clientEventId),
      )).limit(1);

      if (existing) {
        duplicates++;
        continue;
      }

      const insertedRows = await drizzleDb.insert(footfallEvents).values({
            deviceId: device.id,
            clientEventId: item.clientEventId,
            eventType: item.eventType,
            occurredAt,
            metadata: item.metadata ?? undefined,
          }).onConflictDoNothing({ target: [footfallEvents.deviceId, footfallEvents.clientEventId] }).returning({ id: footfallEvents.id });
      if (insertedRows.length > 0) {
        inserted++;
        lastInsertedEventType = item.eventType;
        lastOccurredAt = occurredAt;
      } else {
        duplicates++;
      }
    }

    const currentOccupancy = await this.getCurrentOccupancy();

    // If new physical footfall events were inserted, broadcast the updated state
    if (inserted > 0 && lastInsertedEventType) {
      try {
        await this.generateSnapshot(lastOccurredAt);
      } catch {
        // Non-blocking snapshot update
      }

      eventBus.emit(REALTIME_EVENTS.FOOTFALL_UPDATED, {
        eventType: lastInsertedEventType,
        gateId: device.deviceId,
        currentOccupancy,
        timestamp: lastOccurredAt.toISOString(),
      });
    }

    return {
      success: true,
      totalReceived: input.events.length,
      inserted,
      duplicates,
      currentOccupancy,
    };
  }

  /**
   * Retrieves summary footfall telemetry metrics for the current operational day.
   */
  async getFootfallSummary(): Promise<FootfallSummaryDTO> {
    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);

    const [eventsToday, latestEvent] = await Promise.all([
      drizzleDb.select({ eventType: footfallEvents.eventType, occurredAt: footfallEvents.occurredAt })
        .from(footfallEvents).where(gte(footfallEvents.occurredAt, startOfDay)).orderBy(asc(footfallEvents.occurredAt)),
      drizzleDb.select({ occurredAt: footfallEvents.occurredAt }).from(footfallEvents)
        .orderBy(desc(footfallEvents.occurredAt)).limit(1).then(([row]) => row),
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
      drizzleDb.select({ value: count() }).from(footfallEvents).where(and(
        eq(footfallEvents.eventType, FootfallEventType.IN), gte(footfallEvents.occurredAt, startOfHour), lt(footfallEvents.occurredAt, endOfHour),
      )).then(([row]) => row?.value ?? 0),
      drizzleDb.select({ value: count() }).from(footfallEvents).where(and(
        eq(footfallEvents.eventType, FootfallEventType.OUT), gte(footfallEvents.occurredAt, startOfHour), lt(footfallEvents.occurredAt, endOfHour),
      )).then(([row]) => row?.value ?? 0),
    ]);

    const netOccupancy = Math.max(0, countIn - countOut);

    // Find existing snapshot for this hour bucket or create a new one
    const [existing] = await drizzleDb.select().from(footfallSnapshots)
      .where(eq(footfallSnapshots.timestamp, startOfHour)).limit(1);

    let snapshot;
    if (existing) {
      [snapshot] = await drizzleDb.update(footfallSnapshots).set({
          countIn,
          countOut,
          netOccupancy,
        }).where(eq(footfallSnapshots.id, existing.id)).returning();
    } else {
      [snapshot] = await drizzleDb.insert(footfallSnapshots).values({
          timestamp: startOfHour,
          hourOfDay: startOfHour.getUTCHours(),
          dayOfWeek: startOfHour.getUTCDay(),
          countIn,
          countOut,
          netOccupancy,
        }).returning();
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

    let dateFilter;

    if (dateStr) {
      const startOfDay = new Date(`${dateStr}T00:00:00.000Z`);
      const endOfDay = new Date(`${dateStr}T23:59:59.999Z`);
      dateFilter = and(gte(footfallSnapshots.timestamp, startOfDay), lte(footfallSnapshots.timestamp, endOfDay));
    }

    const snapshots = await drizzleDb.select().from(footfallSnapshots)
      .where(dateFilter).orderBy(desc(footfallSnapshots.timestamp)).limit(100);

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
    const events = await drizzleDb.query.footfallEvents.findMany({
      limit,
      orderBy: [desc(footfallEvents.occurredAt)],
      with: { device: true },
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

  /**
   * Lists registered IoT devices and their current operational status.
   */
  async listDevices(): Promise<DeviceDTO[]> {
    const deviceRows = await drizzleDb.select().from(devices).orderBy(asc(devices.createdAt));

    return deviceRows.map((d) => ({
      id: d.id,
      deviceId: d.deviceId,
      deviceType: d.deviceType as DeviceType,
      name: d.name,
      location: d.location,
      isActive: d.isActive,
      lastSeenAt: d.lastSeenAt,
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
    }));
  }
}

export const footfallService = new FootfallService();
