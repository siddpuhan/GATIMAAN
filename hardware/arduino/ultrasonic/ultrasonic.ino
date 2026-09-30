const int trigPin = 9;
const int echoPin = 10;

// Configurable RGB LED pins
const int redPin = 6;
const int greenPin = 5;
const int bluePin = 3;

const int THRESHOLD_CM = 15;
const int HYSTERESIS_CM = 18;

long duration;
int distance;
bool objectDetected = false;

// Non-blocking RGB blink timing
unsigned long lastBlinkTime = 0;
bool ledState = false;
const unsigned long BLINK_INTERVAL_MS = 150;

void setRgbColor(bool red, bool green, bool blue) {
  digitalWrite(redPin, red ? HIGH : LOW);
  digitalWrite(greenPin, green ? HIGH : LOW);
  digitalWrite(bluePin, blue ? HIGH : LOW);
}

void turnOffRgb() {
  setRgbColor(false, false, false);
}

void setup() {
  Serial.begin(9600);

  pinMode(trigPin, OUTPUT);
  pinMode(echoPin, INPUT);

  pinMode(redPin, OUTPUT);
  pinMode(greenPin, OUTPUT);
  pinMode(bluePin, OUTPUT);

  turnOffRgb();

  Serial.println("GATIMAAN SENSOR READY");
}

void loop() {
  digitalWrite(trigPin, LOW);
  delayMicroseconds(2);

  digitalWrite(trigPin, HIGH);
  delayMicroseconds(10);
  digitalWrite(trigPin, LOW);

  // Measure echo pulse width (30ms timeout ~ 5 meters max range)
  duration = pulseIn(echoPin, HIGH, 30000);

  if (duration == 0) {
    distance = 999;
  } else {
    distance = duration * 0.034 / 2;
  }

  Serial.print("Distance: ");
  Serial.print(distance);
  Serial.println(" cm");

  // State-machine for ENTRY detection with debouncing and hysteresis
  if (distance > 0 && distance <= THRESHOLD_CM) {
    if (!objectDetected) {
      objectDetected = true;
      Serial.println("ENTRY");
    }

    // Non-blocking RGB LED blink while in detection zone
    unsigned long currentMillis = millis();
    if (currentMillis - lastBlinkTime >= BLINK_INTERVAL_MS) {
      lastBlinkTime = currentMillis;
      ledState = !ledState;
      if (ledState) {
        // Blink Emerald/Green for entry detection
        setRgbColor(false, true, false);
      } else {
        turnOffRgb();
      }
    }
  } else if (distance >= HYSTERESIS_CM || distance == 999) {
    // Reset state and turn off LED once object moves away
    objectDetected = false;
    turnOffRgb();
    ledState = false;
  }

  delay(100);
}
