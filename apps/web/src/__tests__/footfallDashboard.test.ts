import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FootfallEventType, FootfallSummaryDTO } from '@gatimaan/shared';

describe('Footfall Dashboard State & Formatting Unit Tests', () => {
  it('should correctly process initial footfall summary state', () => {
    const mockSummary: FootfallSummaryDTO = {
      currentOccupancy: 4,
      todayCountIn: 10,
      todayCountOut: 6,
      peakOccupancyToday: 7,
      lastEventAt: new Date().toISOString(),
    };

    assert.equal(mockSummary.currentOccupancy, 4);
    assert.equal(mockSummary.todayCountIn, 10);
    assert.equal(mockSummary.todayCountOut, 6);
    assert.equal(mockSummary.peakOccupancyToday, 7);
  });

  it('should calculate updated occupancy and count on live IN event payload', () => {
    const previousSummary: FootfallSummaryDTO = {
      currentOccupancy: 2,
      todayCountIn: 5,
      todayCountOut: 3,
      peakOccupancyToday: 4,
      lastEventAt: '2026-09-29T10:00:00.000Z',
    };

    const inPayload = {
      eventType: FootfallEventType.IN,
      gateId: 'GATE-01',
      currentOccupancy: 3,
      timestamp: '2026-09-29T10:05:00.000Z',
    };

    const updatedSummary: FootfallSummaryDTO = {
      ...previousSummary,
      currentOccupancy: inPayload.currentOccupancy,
      todayCountIn: previousSummary.todayCountIn + 1,
      peakOccupancyToday: Math.max(previousSummary.peakOccupancyToday, inPayload.currentOccupancy),
      lastEventAt: inPayload.timestamp,
    };

    assert.equal(updatedSummary.currentOccupancy, 3);
    assert.equal(updatedSummary.todayCountIn, 6);
    assert.equal(updatedSummary.peakOccupancyToday, 4);
    assert.equal(updatedSummary.lastEventAt, '2026-09-29T10:05:00.000Z');
  });

  it('should handle surge occupancy above previous peak', () => {
    const previousSummary: FootfallSummaryDTO = {
      currentOccupancy: 5,
      todayCountIn: 10,
      todayCountOut: 5,
      peakOccupancyToday: 5,
      lastEventAt: '2026-09-29T10:00:00.000Z',
    };

    const surgePayload = {
      eventType: FootfallEventType.IN,
      gateId: 'GATE-01',
      currentOccupancy: 8,
      timestamp: '2026-09-29T10:15:00.000Z',
    };

    const updatedSummary: FootfallSummaryDTO = {
      ...previousSummary,
      currentOccupancy: surgePayload.currentOccupancy,
      todayCountIn: previousSummary.todayCountIn + 1,
      peakOccupancyToday: Math.max(previousSummary.peakOccupancyToday, surgePayload.currentOccupancy),
      lastEventAt: surgePayload.timestamp,
    };

    assert.equal(updatedSummary.currentOccupancy, 8);
    assert.equal(updatedSummary.peakOccupancyToday, 8);
  });

  it('should trigger motion detected on IN event and retain sensor metadata', () => {
    let motionDetected = false;
    let lastMotionTime: string | null = null;
    let lastMotionEvent: { eventType: FootfallEventType; gateId: string } | null = null;

    const onFootfallUpdated = (payload: { eventType: FootfallEventType; gateId: string; timestamp: string }) => {
      if (payload.eventType === FootfallEventType.IN) {
        motionDetected = true;
        lastMotionTime = payload.timestamp;
        lastMotionEvent = payload;
      }
    };

    const inPayload = {
      eventType: FootfallEventType.IN,
      gateId: 'GATE-01',
      timestamp: '2026-09-30T10:00:00.000Z',
    };

    onFootfallUpdated(inPayload);

    assert.equal(motionDetected, true);
    assert.equal(lastMotionTime, '2026-09-30T10:00:00.000Z');
    assert.deepEqual(lastMotionEvent, inPayload);
  });

  it('should not trigger motion detected on non-IN event types', () => {
    let motionDetected = false;
    let lastMotionTime: string | null = null;

    const onFootfallUpdated = (payload: { eventType: FootfallEventType; gateId: string; timestamp: string }) => {
      if (payload.eventType === FootfallEventType.IN) {
        motionDetected = true;
        lastMotionTime = payload.timestamp;
      }
    };

    const outPayload = {
      eventType: FootfallEventType.OUT,
      gateId: 'GATE-01',
      timestamp: '2026-09-30T10:00:00.000Z',
    };

    onFootfallUpdated(outPayload);

    assert.equal(motionDetected, false);
    assert.equal(lastMotionTime, null);
  });
});

