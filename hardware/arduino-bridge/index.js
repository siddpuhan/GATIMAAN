require("dotenv").config();

const { SerialPort } = require("serialport");
const { ReadlineParser } = require("@serialport/parser-readline");

const API_URL = process.env.API_URL || "http://localhost:8000";
const DEVICE_ID = process.env.DEVICE_ID || "GATE-01";
const DEVICE_KEY = process.env.DEVICE_KEY;
const SERIAL_PORT = process.env.SERIAL_PORT || "COM15";
const BAUD_RATE = parseInt(process.env.BAUD_RATE, 10) || 9600;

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
console.log("---------------------------------");
console.log("Connecting to Arduino...\n");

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
  console.log("🚀 Bridge is ready. Waiting for ENTRY events...\n");
});

port.on("close", () => {
  console.warn(`⚠️  Serial port ${SERIAL_PORT} closed/disconnected.`);
});

port.on("error", (error) => {
  console.error(`❌ Arduino serial error on ${SERIAL_PORT}:`, error.message);
});

parser.on("data", async (message) => {
  const line = message.trim();
  if (!line) return;

  console.log(`[Arduino] ${line}`);

  // Ignore initial startup/diagnostic messages
  if (line === "GATIMAAN SENSOR READY") {
    console.log("ℹ️  Arduino sensor confirmed READY.\n");
    return;
  }

  if (line !== "ENTRY") {
    return;
  }

  console.log(">>> 🚶 FOOTFALL ENTRY DETECTED <<<");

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
      rawMessage: line,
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
        `❌ Backend API rejected event (${response.status}): ${responseText}\n`
      );
      return;
    }

    let parsedResult;
    try {
      parsedResult = JSON.parse(responseText);
    } catch {
      parsedResult = responseText;
    }

    console.log("✅ Footfall event ingested successfully!");
    console.log(`   Client Event ID: ${clientEventId}`);
    if (parsedResult && typeof parsedResult === "object") {
      console.log(`   Event Type:      ${parsedResult.eventType || "IN"}`);
      console.log(`   Is Duplicate:    ${parsedResult.isDuplicate || false}`);
    }
    console.log("");
  } catch (error) {
    console.error("❌ Failed to reach GATIMAAN API:", error.message, "\n");
  }
});