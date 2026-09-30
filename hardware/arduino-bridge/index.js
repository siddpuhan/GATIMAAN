require("dotenv").config();

const { SerialPort } = require("serialport");
const { ReadlineParser } = require("@serialport/parser-readline");

const API_URL = process.env.API_URL || "http://localhost:8000";
const DEVICE_ID = process.env.DEVICE_ID || "GATE-01";
const DEVICE_KEY = process.env.DEVICE_KEY;
const SERIAL_PORT = process.env.SERIAL_PORT || "COM15";
const BAUD_RATE = parseInt(process.env.BAUD_RATE, 10) || 9600;

// Configurable threshold, hysteresis, and debounce for live hackathon demonstration
const DISTANCE_THRESHOLD_CM = parseInt(process.env.FOOTFALL_DISTANCE_THRESHOLD_CM, 10) || 15;
const HYSTERESIS_THRESHOLD_CM = parseInt(process.env.FOOTFALL_HYSTERESIS_THRESHOLD_CM, 10) || 18;
const DEBOUNCE_MS = parseInt(process.env.FOOTFALL_DEBOUNCE_MS, 10) || 300;
const MAX_VALID_DISTANCE_CM = 400; // HC-SR04 practical physical limit

if (!API_URL || !DEVICE_ID || !DEVICE_KEY) {
  console.error("❌ Missing bridge environment configuration in .env.");
  console.error("   Required: API_URL, DEVICE_ID, DEVICE_KEY");
  process.exit(1);
}

console.log("=================================");
console.log("     GATIMAAN Arduino Bridge     ");
console.log("=================================");
console.log(`📡 Target API:    ${API_URL}`);
console.log(`🏷️  Device ID:     ${DEVICE_ID}`);
console.log(`🔌 Serial Port:   ${SERIAL_PORT} @ ${BAUD_RATE} baud`);
console.log(`📏 Detection:     <= ${DISTANCE_THRESHOLD_CM} cm (Reset: >= ${HYSTERESIS_THRESHOLD_CM} cm)`);
console.log(`⏱️  Debounce:      ${DEBOUNCE_MS} ms (Fast Demo Mode)`);
console.log("---------------------------------");
console.log("Connecting to Arduino...\n");

// State machine for edge-triggered presence detection
let isPersonPresent = false;
let lastTriggerTime = 0;

async function sendFootfallEvent(rawDistance) {
  const clientEventId = `arduino-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;

  const payload = {
    clientEventId,
    eventType: "IN",
    occurredAt: new Date().toISOString(),
    metadata: {
      source: "arduino-uno",
      sensor: "HC-SR04",
      distanceCm: rawDistance ?? null,
    },
  };

  try {
    const response = await fetch(`${API_URL}/api/iot/footfall`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-device-id": DEVICE_ID,
        "x-device-key": DEVICE_KEY,
      },
      body: JSON.stringify(payload),
    });

    const responseText = await response.text();

    if (!response.ok) {
      console.error(
        `❌ [IoT] Backend API rejected event (${response.status}): ${responseText}\n`
      );
      return;
    }

    let parsedResult;
    try {
      parsedResult = JSON.parse(responseText);
    } catch {
      parsedResult = responseText;
    }

    console.log("[IoT] Footfall event ingested successfully");
    console.log(`   Client Event ID: ${clientEventId}`);
    if (parsedResult && typeof parsedResult === "object") {
      console.log(`   Event Type:      ${parsedResult.eventType || "IN"}`);
      console.log(`   Current Net:     ${parsedResult.currentOccupancy ?? "N/A"}`);
      console.log(`   Is Duplicate:    ${parsedResult.isDuplicate || false}`);
    }
    console.log("");
  } catch (error) {
    console.error("❌ [IoT] Failed to reach GATIMAAN API:", error.message, "\n");
  }
}

const port = new SerialPort({
  path: SERIAL_PORT,
  baudRate: BAUD_RATE,
  autoOpen: false,
});

const parser = port.pipe(
  new ReadlineParser({
    delimiter: "\r\n",
  })
);

port.open((err) => {
  if (err) {
    console.error(`❌ Failed to open serial port ${SERIAL_PORT}:`, err.message);
    if (err.message.includes("Access denied")) {
      console.error("\n💡 TROUBLESHOOTING TIP:");
      console.error("   COM port access was denied because another program is holding it.");
      console.error("   1. Close the Serial Monitor or Serial Plotter in Arduino IDE.");
      console.error("   2. Ensure no other terminal, PuTTY, or bridge process is open.");
      console.error("   3. Restart this bridge.\n");
    } else if (err.message.includes("File not found") || err.message.includes("cannot find")) {
      console.error("\n💡 TROUBLESHOOTING TIP:");
      console.error(`   ${SERIAL_PORT} was not found. Please verify the Arduino USB cable is plugged in.`);
    }
  }
});

port.on("open", () => {
  console.log(`✅ Connected to Arduino on ${SERIAL_PORT}`);
  console.log("🚀 Bridge is ready. Monitoring live sensor telemetry...\n");
});

port.on("close", () => {
  console.warn(`⚠️  Serial port ${SERIAL_PORT} closed/disconnected.`);
});

port.on("error", (error) => {
  console.error(`❌ Arduino serial error on ${SERIAL_PORT}:`, error.message);
});

parser.on("data", (message) => {
  const rawLine = message.trim();
  if (!rawLine) return;

  // Clean trailing corrupted characters (e.g. "cmm", "cm cm")
  const line = rawLine.replace(/cm.*$/i, "cm").trim();

  // 1. Check for startup / diagnostic handshake
  if (line === "GATIMAAN SENSOR READY") {
    console.log(`[Arduino] ${line}`);
    console.log("ℹ️  Arduino sensor confirmed READY.\n");
    return;
  }

  // 2. Direct firmware ENTRY signal compatibility
  if (line === "ENTRY") {
    console.log(`[Arduino] ${line}`);
    const now = Date.now();
    if (now - lastTriggerTime >= DEBOUNCE_MS) {
      lastTriggerTime = now;
      console.log("\n[IoT] Person detected");
      console.log("[IoT] ENTRY event generated");
      void sendFootfallEvent(null);
    }
    return;
  }

  // 3. Parse distance telemetry
  const distanceMatch = line.match(/Distance:\s*(\d+)/i);
  if (distanceMatch) {
    const distance = parseInt(distanceMatch[1], 10);

    // Filter invalid / unrealistic HC-SR04 readings (e.g. 1191 cm, 0 cm, or > 400 cm)
    if (distance <= 0 || distance > MAX_VALID_DISTANCE_CM) {
      console.log(`[Arduino] Distance: ${distance} cm (ignored: out-of-range)`);
      return;
    }

    console.log(`[Arduino] Distance: ${distance} cm`);

    const now = Date.now();

    // Edge-triggered detection: Transition from IDLE to IN-RANGE
    if (distance <= DISTANCE_THRESHOLD_CM) {
      if (!isPersonPresent && now - lastTriggerTime >= DEBOUNCE_MS) {
        isPersonPresent = true;
        lastTriggerTime = now;
        console.log(`\n[IoT] Person detected (${distance} cm <= ${DISTANCE_THRESHOLD_CM} cm)`);
        console.log("[IoT] ENTRY event generated");
        void sendFootfallEvent(distance);
      }
    } else if (distance >= HYSTERESIS_THRESHOLD_CM) {
      // Fast Reset: Transition from IN-RANGE back to IDLE immediately
      if (isPersonPresent) {
        isPersonPresent = false;
      }
    }
    return;
  }

  // Fallback for any other custom serial lines
  console.log(`[Arduino] ${line}`);
});