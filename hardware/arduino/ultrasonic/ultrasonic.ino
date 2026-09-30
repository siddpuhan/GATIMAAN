// ============================================================================
// GATIMAAN - Smart Queue & Footfall Management System
// Firmware: HC-SR04 Ultrasonic Sensor + Common-Cathode RGB LED Indicator
// Hardware: Arduino UNO (ATmega328P)
// ============================================================================

// HC-SR04 Ultrasonic Sensor Pins
const int trigPin = 9;
const int echoPin = 10;

// Common-Cathode 4-Pin RGB LED Pins (PWM capable on Arduino UNO)
// Pinout: R -> D3, G -> D5, B -> D6, COM -> GND
const int redPin = 3;
const int greenPin = 5;
const int bluePin = 6;

// Operational Thresholds (in centimeters)
const int THRESHOLD_CM = 15;        // Entry trigger distance (<= 15 cm)
const int HYSTERESIS_CM = 18;       // Reset trigger distance (>= 18 cm)
const int MIN_VALID_CM = 1;         // Minimum valid distance reading
const int MAX_VALID_CM = 400;       // Maximum valid physical HC-SR04 range

// Safe Current-Limiting PWM Brightness (~10% duty cycle: safe for direct pin drive without resistors)
const uint8_t PWM_BRIGHTNESS = 25;  // Range: 20 - 30 out of 255

// State Tracking
bool objectDetected = false;
unsigned long lastBlinkTime = 0;
bool greenBlinkState = false;
const unsigned long BLINK_INTERVAL_MS = 300; // 300ms ON / 300ms OFF

// ----------------------------------------------------------------------------
// RGB Helper Functions (Common-Cathode: PWM > 0 = ON, PWM = 0 = OFF)
// ----------------------------------------------------------------------------
void setRGBColor(uint8_t r, uint8_t g, uint8_t b) {
  analogWrite(redPin, r);
  analogWrite(greenPin, g);
  analogWrite(bluePin, b);
}

void turnOffRGB() {
  setRGBColor(0, 0, 0);
}

void setDetectedLED() {
  // Solid RED, Green OFF, Blue OFF
  setRGBColor(PWM_BRIGHTNESS, 0, 0);
}

void setReadyLED() {
  // Non-blocking green blink at low PWM (300ms ON / 300ms OFF)
  unsigned long currentMillis = millis();
  if (currentMillis - lastBlinkTime >= BLINK_INTERVAL_MS) {
    lastBlinkTime = currentMillis;
    greenBlinkState = !greenBlinkState;
  }
  setRGBColor(0, greenBlinkState ? PWM_BRIGHTNESS : 0, 0);
}

void updateLED() {
  if (objectDetected) {
    setDetectedLED();
  } else {
    setReadyLED();
  }
}

// ----------------------------------------------------------------------------
// Arduino Setup Routine
// ----------------------------------------------------------------------------
void setup() {
  Serial.begin(9600);

  // Initialize HC-SR04 Pins
  pinMode(trigPin, OUTPUT);
  pinMode(echoPin, INPUT);

  // Initialize RGB LED Pins
  pinMode(redPin, OUTPUT);
  pinMode(greenPin, OUTPUT);
  pinMode(bluePin, OUTPUT);

  // Initial LED State: Turn off all LEDs
  turnOffRGB();

  Serial.println("GATIMAAN SENSOR READY");
}

// ----------------------------------------------------------------------------
// Main Loop
// ----------------------------------------------------------------------------
void loop() {
  // 1. Send 10µs ultrasonic trigger pulse
  digitalWrite(trigPin, LOW);
  delayMicroseconds(2);
  digitalWrite(trigPin, HIGH);
  delayMicroseconds(10);
  digitalWrite(trigPin, LOW);

  // 2. Measure echo pulse duration (30ms timeout = ~5.1 meters max range)
  long duration = pulseIn(echoPin, HIGH, 30000);

  int distance = 0;
  if (duration == 0) {
    distance = 999; // Echo timeout / completely clear path
  } else {
    distance = (int)(duration / 58.0); // Standard ultrasonic distance formula (cm)
  }

  // 3. Process Telemetry and State Transitions
  if (distance >= MIN_VALID_CM && distance <= MAX_VALID_CM) {
    // Print distance telemetry for bridge compatibility
    Serial.print("Distance: ");
    Serial.print(distance);
    Serial.println(" cm");

    // Detection State Machine
    if (distance <= THRESHOLD_CM) {
      if (!objectDetected) {
        objectDetected = true;
        Serial.println("ENTRY"); // Exactly ONE ENTRY event upon crossing
        Serial.println("[Arduino] Detection: PERSON DETECTED");
        Serial.println("[Arduino] RGB: RED");
      }
    } else if (distance >= HYSTERESIS_CM) {
      if (objectDetected) {
        objectDetected = false;
        Serial.println("[Arduino] Status: READY");
        Serial.println("[Arduino] RGB: GREEN BLINK");
      }
    }
  } else if (duration == 0 || distance == 999) {
    // Clear path (no echo received within 5m). Reset if previously detected.
    if (objectDetected) {
      objectDetected = false;
      Serial.println("[Arduino] Status: READY");
      Serial.println("[Arduino] RGB: GREEN BLINK");
    }
  }

  // 4. Update RGB LED state (Non-blocking: Solid RED if detected, Blinking GREEN if ready)
  updateLED();

  // 5. Responsive loop delay (~20 Hz sampling rate)
  delay(50);
}