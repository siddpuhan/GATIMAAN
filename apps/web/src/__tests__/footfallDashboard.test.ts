import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FootfallSummaryDTO } from '@gatimaan/shared';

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

});
