import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getIndoorMapConfig, INDOOR_MAPS_CONFIG } from '../config/indoorMaps.js';

describe('Indoor Wayfinding Configuration & Resolution Unit Tests', () => {
  // Test Case 1: DOM / Domicile -> Revenue & Land Records map
  it('should correctly resolve DOM / Domicile certificate service to Revenue & Land Records map', () => {
    const map = getIndoorMapConfig({
      code: 'DOM',
      name: 'Domicile / Local Resident Certificate',
      description: 'State domicile & resident certificate issuance (स्थानीय निवासी प्रमाण पत्र) • Revenue / Tehsil Services',
    });
    assert.ok(map);
    assert.equal(map?.id, 'revenue-land-records');
    assert.equal(map?.destinationName, 'Revenue & Land Records Counter');
    assert.equal(map?.floor, 'First Floor');
    assert.equal(map?.mapImageUrl, '/maps/revenue-land-records-map.png');
    assert.ok(map?.steps.length >= 4);
  });

  // Test Case 2: Revenue & Land Records -> Revenue & Land Records map
  it('should correctly resolve Revenue & Land Records service by code to Revenue & Land Records map', () => {
    const map = getIndoorMapConfig({ code: 'LAND', name: 'Land Records — Khasra / B-1 / Naksha' });
    assert.ok(map);
    assert.equal(map?.id, 'revenue-land-records');
    assert.equal(map?.destinationName, 'Revenue & Land Records Counter');
    assert.equal(map?.floor, 'First Floor');
    assert.equal(map?.mapImageUrl, '/maps/revenue-land-records-map.png');
  });

  it('should correctly resolve Revenue & Land Records service by name keyword', () => {
    const map = getIndoorMapConfig({ code: 'CUSTOM_REV', name: 'Tehsil Revenue & Land Records Section' });
    assert.ok(map);
    assert.equal(map?.id, 'revenue-land-records');
    assert.equal(map?.destinationName, 'Revenue & Land Records Counter');
  });

  // Test Case 3: Aadhaar -> Aadhaar map
  it('should correctly resolve Aadhaar Services by code to Aadhaar map', () => {
    const map = getIndoorMapConfig({ code: 'AAD', name: 'Aadhaar Enrollment / Update Assistance' });
    assert.ok(map);
    assert.equal(map?.id, 'aadhaar-services');
    assert.equal(map?.destinationName, 'Aadhaar Service Counter');
    assert.equal(map?.floor, 'First Floor');
    assert.equal(map?.mapImageUrl, '/maps/aadhaar-counter-map.png');
    assert.ok(map?.steps.length >= 4);
  });

  it('should correctly resolve Aadhaar Services by Hindi name keyword', () => {
    const map = getIndoorMapConfig({ code: 'OTHER', name: 'आधार सेवा केंद्र' });
    assert.ok(map);
    assert.equal(map?.id, 'aadhaar-services');
  });

  it('should resolve indoor map via assigned counter fallback', () => {
    // Ticket with unmapped code, but assigned to Desk #3 (Revenue & Land Records)
    const mapViaCounterNum = getIndoorMapConfig({ code: 'UNKNOWN', name: 'General Request' }, { counterNumber: 3, name: 'Revenue & Land Records' });
    assert.ok(mapViaCounterNum);
    assert.equal(mapViaCounterNum?.id, 'revenue-land-records');

    // Ticket assigned to Desk #5 (Aadhaar Services)
    const mapViaCounter5 = getIndoorMapConfig(null, { counterNumber: 5, name: 'Aadhaar Services' });
    assert.ok(mapViaCounter5);
    assert.equal(mapViaCounter5?.id, 'aadhaar-services');
  });

  it('should return null for services without a configured indoor map', () => {
    const electricityMap = getIndoorMapConfig({ code: 'ELEC', name: 'Electricity Bill Payment' });
    assert.equal(electricityMap, null);

    const nullMap = getIndoorMapConfig(null);
    assert.equal(nullMap, null);
  });

  it('should verify all configured maps reference local offline-bundled assets', () => {
    for (const key of Object.keys(INDOOR_MAPS_CONFIG)) {
      const config = INDOOR_MAPS_CONFIG[key];
      assert.ok(config.mapImageUrl.startsWith('/maps/'), 'Map asset must be local in public/maps');
      assert.ok(!config.mapImageUrl.startsWith('http://'), 'Must not use external unbundled URLs');
      assert.ok(!config.mapImageUrl.startsWith('https://'), 'Must not use external unbundled URLs');
    }
  });
});
