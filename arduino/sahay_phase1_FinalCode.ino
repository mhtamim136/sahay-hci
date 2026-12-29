// Sahay - Phase 1: switch -> one SPACE key (USB keyboard), LED + buzzer feedback
// Board: Pro Micro 5V/16MHz (ATmega32U4)
// IDE board: "SparkFun Pro Micro" (5V, 16MHz) or "Arduino Leonardo"
//
// Wiring: hand switch D4-GND, foot switch D5-GND (can stay unplugged),
//         LED D8 via 220 ohm, buzzer D9 via 1k ohm + 2N2222 driver.

#include <Keyboard.h>

const uint8_t PIN_HAND = 4;
const uint8_t PIN_FOOT = 5;
const uint8_t PIN_LED  = 8;
const uint8_t PIN_BUZ  = 9;

const unsigned long DEBOUNCE_MS = 30;   // shorter pulses are ignored silently
const unsigned long MIN_GAP_MS  = 300;  // faster repeat presses are rejected

const unsigned int OK_HZ = 2000;
const unsigned int OK_MS = 60;
const unsigned int REJECT_HZ = 400;     // low beep = press ignored
const unsigned int REJECT_MS = 120;

bool stablePressed = false;
bool lastRaw = false;
unsigned long rawChangedAt = 0;
unsigned long lastSpaceAt = 0;
bool anySpaceSent = false;

// hand OR foot: either one pressed counts as "pressed"
bool rawPressed() {
  return digitalRead(PIN_HAND) == LOW || digitalRead(PIN_FOOT) == LOW;
}

void onPress(unsigned long now) {
  if (!anySpaceSent || (now - lastSpaceAt) >= MIN_GAP_MS) {
    Keyboard.write(' ');
    lastSpaceAt = now;
    anySpaceSent = true;
    digitalWrite(PIN_LED, HIGH);
    tone(PIN_BUZ, OK_HZ, OK_MS);
  } else {
    tone(PIN_BUZ, REJECT_HZ, REJECT_MS);
  }
}

void setup() {
  pinMode(PIN_HAND, INPUT_PULLUP);
  pinMode(PIN_FOOT, INPUT_PULLUP);
  pinMode(PIN_LED, OUTPUT);
  digitalWrite(PIN_LED, LOW);
  pinMode(PIN_BUZ, OUTPUT);
  digitalWrite(PIN_BUZ, LOW);

  // power-on self-test: LED on, two short rising beeps, LED off
  digitalWrite(PIN_LED, HIGH);
  tone(PIN_BUZ, 1500, 60);
  delay(120);
  tone(PIN_BUZ, 2500, 60);
  delay(120);
  digitalWrite(PIN_LED, LOW);

  // a switch already held at power-up must be released first
  lastRaw = rawPressed();
  stablePressed = lastRaw;
  rawChangedAt = millis();

  Keyboard.begin();
}

void loop() {
  unsigned long now = millis();
  bool raw = rawPressed();

  if (raw != lastRaw) {
    lastRaw = raw;
    rawChangedAt = now;
  }

  if (raw != stablePressed && (now - rawChangedAt) >= DEBOUNCE_MS) {
    stablePressed = raw;
    if (stablePressed) {
      onPress(now);
    } else {
      digitalWrite(PIN_LED, LOW);
    }
  }
}
