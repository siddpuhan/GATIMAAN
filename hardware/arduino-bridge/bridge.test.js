const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

describe("Arduino Bridge Telemetry & Edge Detection Logic", () => {
  const DISTANCE_THRESHOLD_CM = 15;
  const HYSTERESIS_THRESHOLD_CM = 18;
  const DEBOUNCE_MS = 300;
  const MAX_VALID_DISTANCE_CM = 400;

  function parseDistance(rawLine) {
    const cleaned = rawLine.trim().replace(/cm.*$/i, "cm").trim();
    const match = cleaned.match(/Distance:\s*(\d+)/i);
    if (!match) return null;
    const dist = parseInt(match[1], 10);
    if (dist <= 0 || dist > MAX_VALID_DISTANCE_CM) return null;
    return dist;
  }

  it("should parse valid distance strings and handle trailing character corruption", () => {
    assert.equal(parseDistance("Distance: 14 cm"), 14);
    assert.equal(parseDistance("Distance: 3 cmm"), 3);
    assert.equal(parseDistance("Distance: 4 cm cm"), 4);
    assert.equal(parseDistance("Distance: 25 cm"), 25);
  });

  it("should filter out-of-range or invalid readings", () => {
    assert.equal(parseDistance("Distance: 1191 cm"), null);
    assert.equal(parseDistance("Distance: 0 cm"), null);
    assert.equal(parseDistance("Distance: -5 cm"), null);
    assert.equal(parseDistance("GATIMAAN SENSOR READY"), null);
    assert.equal(parseDistance("ENTRY"), null);
  });

  it("should trigger edge detection on first approach and suppress duplicates while in range", () => {
    let isPersonPresent = false;
    let lastTriggerTime = 0;
    let entryCount = 0;

    function processReading(distance, currentTime) {
      if (distance <= DISTANCE_THRESHOLD_CM) {
        if (!isPersonPresent && currentTime - lastTriggerTime >= DEBOUNCE_MS) {
          isPersonPresent = true;
          lastTriggerTime = currentTime;
          entryCount++;
        }
      } else if (distance >= HYSTERESIS_THRESHOLD_CM) {
        if (isPersonPresent) {
          isPersonPresent = false;
        }
      }
    }

    // Hand approaches (30cm -> 25cm -> 14cm)
    processReading(30, 1000);
    assert.equal(entryCount, 0);
    assert.equal(isPersonPresent, false);

    processReading(25, 1200);
    assert.equal(entryCount, 0);

    // Crosses threshold at 14cm
    processReading(14, 1500);
    assert.equal(entryCount, 1);
    assert.equal(isPersonPresent, true);

    // Hand stays close (8cm, 5cm, 7cm) -> NO new entries
    processReading(8, 2000);
    processReading(5, 3000);
    processReading(7, 4000);
    assert.equal(entryCount, 1);
    assert.equal(isPersonPresent, true);

    // Hand moves away (20cm -> 30cm) -> Resets to IDLE
    processReading(20, 5000);
    assert.equal(entryCount, 1);
    assert.equal(isPersonPresent, false);

    // Hand approaches again at 10cm -> ONE new entry
    processReading(10, 7000);
    assert.equal(entryCount, 2);
    assert.equal(isPersonPresent, true);
  });
});
