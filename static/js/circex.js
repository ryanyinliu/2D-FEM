/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* circex.js - Circuit Lab example circuits and guided labs (no DOM: the tests run them too).
   An example lists its parts with the net each pin is on (the engine's format) and a grid position; the lab UI turns
   the nets into net labels on the schematic. A guided lab starts from an example, gives the steps and checks the
   running circuit (current through the LED, the frequency on a net, what the program printed, the bus log, warnings). */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const pt = (ref, type, pins, props, at) => ({ ref, type, pins, props: props || {}, at });
  const X = FS.CircEx = { examples: {}, labs: [], order: [] };
  const ex = (key, o) => { X.examples[key] = Object.assign({ key }, o); X.order.push(key); };

  /* ------------------------------------------------------------ code */
  const BLINK_UNO = `// Blink: the LED on D13 through a 330 Ω resistor
const int LED = 13;
void setup() {
  pinMode(LED, OUTPUT);
  Serial.begin(115200);
}
void loop() {
  digitalWrite(LED, HIGH); Serial.println("on");
  delay(500);
  digitalWrite(LED, LOW);  Serial.println("off");
  delay(500);
}
`;
  const BUTTON_PICO = `# Button on GP14 (to GND, internal pull-up) toggles the LED on GP15
from machine import Pin
import time
led = Pin(15, Pin.OUT)
btn = Pin(14, Pin.IN, Pin.PULL_UP)
count = 0
last = 1
while True:
    now = btn.value()
    if now == 0 and last == 1:      # falling edge = pressed
        count += 1
        led.value(not led.value())
        print("pressed", count)
        time.sleep_ms(30)           # debounce: ignore the contact bounce
    last = now
    time.sleep_ms(2)
`;
  const POT_ESP = `// Potentiometer on IO4 (ADC) sets the LED brightness on IO5 (PWM)
const int POT = 4, LED = 5;
void setup() {
  Serial.begin(115200);
  ledcAttach(LED, 5000, 10);        // 5 kHz, 10-bit duty
}
void loop() {
  int raw = analogRead(POT);        // 0..4095 (12-bit, about 0..3.1 V at 11 dB)
  ledcWrite(LED, raw / 4);
  // raw counts are not linear on the ESP32 (offset ~75 mV, sag mid-range): analogReadMilliVolts() applies the chip's calibration
  Serial.printf("raw %d (naive %.2f V)  calibrated %u mV\\n", raw, raw * 3.1 / 4095, analogReadMilliVolts(POT));
  delay(200);
}
`;
  const IMU_ESP = `// MPU-6050 tilt: pitch and roll from gravity
#include <Wire.h>
const uint8_t MPU = 0x68;
int16_t rd16() { int16_t hi = Wire.read(); int16_t lo = Wire.read(); return (hi << 8) | lo; }
void setup() {
  Serial.begin(115200);
  Wire.begin(8, 9);                  // SDA = IO8, SCL = IO9
  Wire.beginTransmission(MPU); Wire.write(0x6B); Wire.write(0); // wake up (PWR_MGMT_1 = 0)
  Serial.println(Wire.endTransmission() == 0 ? "MPU-6050 found" : "no answer from 0x68");
}
void loop() {
  Wire.beginTransmission(MPU); Wire.write(0x3B); Wire.endTransmission(false);
  Wire.requestFrom(MPU, (uint8_t)6);
  float ax = rd16() / 16384.0, ay = rd16() / 16384.0, az = rd16() / 16384.0;   // ±2 g range
  float pitch = atan2(-ax, sqrt(ay * ay + az * az)) * 180 / PI;
  float roll = atan2(ay, az) * 180 / PI;
  Serial.printf("pitch %.1f roll %.1f\\n", pitch, roll);
  delay(200);
}
`;
  const BME_PICO = `# BME280 weather station: the chip's integer compensation
from machine import Pin, I2C
import time, struct
i2c = I2C(0, sda=Pin(4), scl=Pin(5), freq=400000)
A = 0x76
print("chip id", hex(i2c.readfrom_mem(A, 0xD0, 1)[0]))
T1, T2, T3, P1, P2, P3, P4, P5, P6, P7, P8, P9 = struct.unpack("<HhhHhhhhhhhh", i2c.readfrom_mem(A, 0x88, 24))
H1 = i2c.readfrom_mem(A, 0xA1, 1)[0]
e = i2c.readfrom_mem(A, 0xE1, 7)
H2 = struct.unpack("<h", e[0:2])[0]; H3 = e[2]; H4 = (e[3] << 4) | (e[4] & 15); H5 = (e[5] << 4) | (e[4] >> 4); H6 = struct.unpack("b", e[6:7])[0]
i2c.writeto_mem(A, 0xF2, b"\\x01")       # humidity x1 (must come before ctrl_meas)
i2c.writeto_mem(A, 0xF4, b"\\x27")       # temperature x1, pressure x1, normal mode
while True:
    d = i2c.readfrom_mem(A, 0xF7, 8)
    ap = (d[0] << 12) | (d[1] << 4) | (d[2] >> 4); at = (d[3] << 12) | (d[4] << 4) | (d[5] >> 4); ah = (d[6] << 8) | d[7]
    v1 = (((at >> 3) - (T1 << 1)) * T2) >> 11
    v2 = (((((at >> 4) - T1) * ((at >> 4) - T1)) >> 12) * T3) >> 14
    tf = v1 + v2
    T = ((tf * 5 + 128) >> 8) / 100
    v1 = tf - 128000; v2 = v1 * v1 * P6; v2 = v2 + ((v1 * P5) << 17); v2 = v2 + (P4 << 35)
    v1 = ((v1 * v1 * P3) >> 8) + ((v1 * P2) << 12); v1 = (((1 << 47) + v1) * P1) >> 33
    p = 1048576 - ap; p = (((p << 31) - v2) * 3125) // v1
    v1 = (P9 * (p >> 13) * (p >> 13)) >> 25; v2 = (P8 * p) >> 19; p = ((p + v1 + v2) >> 8) + (P7 << 4)
    h = tf - 76800
    h = (((((ah << 14) - (H4 << 20) - (H5 * h)) + 16384) >> 15) * (((((((h * H6) >> 10) * (((h * H3) >> 11) + 32768)) >> 10) + 2097152) * H2 + 8192) >> 14))
    h = h - (((((h >> 15) * (h >> 15)) >> 7) * H1) >> 4); h = max(0, min(h, 419430400))
    hpa = p / 25600
    print("T %.2f C  P %.2f hPa  RH %.1f %%  altitude %.0f m" % (T, hpa, (h >> 12) / 1024, 44330 * (1 - (hpa / 1013.25) ** 0.1903)))
    time.sleep(1)
`;
  const DS_PICO = `# DS18B20 on GP16 with a 4.7 kΩ pull-up to 3.3 V
import onewire, ds18x20, time
from machine import Pin
ds = ds18x20.DS18X20(onewire.OneWire(Pin(16)))
roms = ds.scan()
print("found", len(roms), "sensor(s)")
while True:
    ds.convert_temp()
    time.sleep_ms(750)                 # 12-bit conversion takes up to 750 ms
    for r in roms:
        print("temperature %.3f C" % ds.read_temp(r))
`;
  const MOTOR_PICO = `# DRV8833 H-bridge: speed and direction by PWM on AIN1 / AIN2
from machine import Pin, PWM
import time
a1 = PWM(Pin(10)); a2 = PWM(Pin(11))
a1.freq(20000); a2.freq(20000)          # 20 kHz: above hearing
def drive(s):                           # s from -1 (full reverse) to 1 (full forward)
    d = int(min(1, abs(s)) * 65535)
    if s >= 0:
        a1.duty_u16(d); a2.duty_u16(0)
    else:
        a1.duty_u16(0); a2.duty_u16(d)
while True:
    for s in (0.5, 1.0, 0, -0.6, -1.0, 0):
        drive(s)
        print("command", s)
        time.sleep(0.5)
`;
  const PID_ESP = `// PID speed control: Pololu 37D gear motor, L298N, encoder on interrupts
const int ENA = 5, IN1 = 6, IN2 = 7, ENC_A = 15, ENC_B = 16;
volatile long ticks = 0;
void IRAM_ATTR onA() { if (digitalRead(ENC_B)) ticks--; else ticks++; }
float kp = 1.5, ki = 25.0, kd = 0.0, integ = 0, prevE = 0;
float pid(float sp, float pv, float dt) {
  float e = sp - pv; integ += e * dt; float d = (e - prevE) / dt; prevE = e;
  float u = kp * e + ki * integ + kd * d;
  if (u > 255) { u = 255; integ -= e * dt; } else if (u < -255) { u = -255; integ -= e * dt; }   // anti-windup
  return u;
}
void drive(int u) { digitalWrite(IN1, u >= 0); digitalWrite(IN2, u < 0); ledcWrite(ENA, abs(u)); }
void setup() {
  Serial.begin(115200);
  pinMode(IN1, OUTPUT); pinMode(IN2, OUTPUT);
  ledcAttach(ENA, 20000, 8);
  pinMode(ENC_A, INPUT_PULLUP); pinMode(ENC_B, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(ENC_A), onA, RISING);
}
const float CPR = 12 * 30;   // rising edges of A per output revolution (12 per motor turn x 30:1 gearbox)
void loop() {
  static uint32_t last = 0; static long lastTicks = 0; static int n = 0;
  uint32_t now = micros();
  if (now - last >= 10000) {             // 100 Hz control loop
    float dt = (now - last) * 1e-6; last = now;
    noInterrupts(); long t = ticks; interrupts();
    float rpm = (t - lastTicks) / CPR / dt * 60.0; lastTicks = t;
    float target = millis() < 1500 ? 150 : 250;
    static float sp = 0;                 // ramp the set-point (600 rpm/s): a step would draw the stall current
    sp += constrain(target - sp, -600 * dt, 600 * dt);
    drive((int)pid(sp, rpm, dt));
    if (++n % 10 == 0) Serial.printf("t=%lu sp=%.0f rpm=%.1f\\n", millis(), sp, rpm);
  }
}
`;
  const SERVO_UNO = `// SG90 servo on channel 0 of a PCA9685 (I2C 0x40), 50 Hz
#include <Wire.h>
const uint8_t PCA = 0x40;
void reg(uint8_t r, uint8_t v) { Wire.beginTransmission(PCA); Wire.write(r); Wire.write(v); Wire.endTransmission(); }
void setPulse(uint8_t ch, uint16_t us) {
  uint16_t off = (uint32_t)us * 4096 / 20000;          // counts of the 20 ms period
  Wire.beginTransmission(PCA); Wire.write(0x06 + 4 * ch);
  Wire.write(0); Wire.write(0); Wire.write(off & 0xFF); Wire.write(off >> 8);
  Wire.endTransmission();
}
void setup() {
  Serial.begin(115200); Wire.begin();
  reg(0x00, 0x10);          // MODE1: sleep (PRE_SCALE is only writable while asleep)
  reg(0xFE, 121);           // 25 MHz / (4096 x 122) = 50 Hz
  reg(0x00, 0x20);          // wake, auto-increment
  delay(1);
}
void loop() {
  for (int a = 0; a <= 180; a += 45) {
    setPulse(0, 500 + (uint32_t)a * 1900 / 180);
    Serial.print("angle "); Serial.println(a);
    delay(700);
  }
}
`;
  const SHIFT_UNO = `// A 5 V Uno talking to a 3.3 V MPU-6050 through a TXS0108E level shifter
#include <Wire.h>
void setup() {
  Serial.begin(115200); Wire.begin();
  Wire.beginTransmission(0x68); Wire.write(0x75); Wire.endTransmission(false);
  Wire.requestFrom(0x68, 1);
  Serial.print("WHO_AM_I = 0x"); Serial.println(Wire.read(), HEX);
}
void loop() {}
`;
  const STEP_UNO = `// A4988: one revolution forward, one back (200 full steps, 1/1)
const int STEP = 3, DIR = 4;
void setup() { pinMode(STEP, OUTPUT); pinMode(DIR, OUTPUT); Serial.begin(115200); }
void loop() {
  for (int d = 0; d < 2; d++) {
    digitalWrite(DIR, d);
    for (int i = 0; i < 200; i++) { digitalWrite(STEP, HIGH); delayMicroseconds(10); digitalWrite(STEP, LOW); delayMicroseconds(2500); }
    Serial.println(d ? "back" : "forward");
    delay(300);
  }
}
`;
  const SONAR_UNO = `// HC-SR04: distance from the echo time (speed of sound 343 m/s at 20 °C)
const int TRIG = 9, ECHO = 10;
void setup() { pinMode(TRIG, OUTPUT); pinMode(ECHO, INPUT); Serial.begin(115200); }
void loop() {
  digitalWrite(TRIG, LOW); delayMicroseconds(2);
  digitalWrite(TRIG, HIGH); delayMicroseconds(10); digitalWrite(TRIG, LOW);
  unsigned long us = pulseIn(ECHO, HIGH, 30000);
  Serial.print("distance "); Serial.print(us * 0.0343 / 2, 1); Serial.println(" cm");
  delay(100);
}
`;
  const CANLIB = `#include <SPI.h>
// minimal MCP2515 driver: 500 kbit/s with the module's 8 MHz crystal
const int CS = 10;
void mw(uint8_t a, uint8_t v) { digitalWrite(CS, LOW); SPI.transfer(0x02); SPI.transfer(a); SPI.transfer(v); digitalWrite(CS, HIGH); }
uint8_t mr(uint8_t a) { digitalWrite(CS, LOW); SPI.transfer(0x03); SPI.transfer(a); uint8_t v = SPI.transfer(0); digitalWrite(CS, HIGH); return v; }
void canInit() {
  pinMode(CS, OUTPUT); digitalWrite(CS, HIGH); SPI.begin();
  digitalWrite(CS, LOW); SPI.transfer(0xC0); digitalWrite(CS, HIGH); delay(5);   // reset: configuration mode
  mw(0x2A, 0x00); mw(0x29, 0x80 | (2 << 3) | 1); mw(0x28, 0x01);              // CNF1-3: 8 MHz / (2 x 8 tq) = 500 kbit/s
  mw(0x60, 0x60); mw(0x2B, 0x01); mw(0x0F, 0x00); delay(1);                    // RXB0 takes everything, RX0 interrupt, normal mode
}
void canSend(uint16_t id, uint8_t* d, uint8_t n) {
  mw(0x31, id >> 3); mw(0x32, (id & 7) << 5); mw(0x35, n); for (uint8_t i = 0; i < n; i++) mw(0x36 + i, d[i]);
  digitalWrite(CS, LOW); SPI.transfer(0x81); digitalWrite(CS, HIGH);           // request to send TXB0
}
bool canRecv(uint16_t* id, uint8_t* d, uint8_t* n) {
  if (!(mr(0x2C) & 1)) return false;
  *id = (mr(0x61) << 3) | (mr(0x62) >> 5); *n = mr(0x65) & 15; for (uint8_t i = 0; i < *n; i++) d[i] = mr(0x66 + i);
  mw(0x2C, 0); return true;
}
`;
  const CAN_A = CANLIB + `void setup() { Serial.begin(115200); canInit(); }
void loop() {
  static uint8_t k = 0; uint8_t d[2] = { k++, 42 };
  canSend(0x123, d, 2); Serial.print("sent 0x123 #"); Serial.println(d[0]);
  unsigned long t = millis(); uint16_t id; uint8_t n, r[8];
  while (millis() - t < 100) if (canRecv(&id, r, &n)) { Serial.print("reply 0x"); Serial.print(id, HEX); Serial.print(" data "); Serial.println(r[0]); break; } else delay(1);   // ask the CAN chip once a millisecond
  delay(200);
}
`;
  const CAN_B = CANLIB + `void setup() { canInit(); }
void loop() { uint16_t id; uint8_t n, r[8]; if (canRecv(&id, r, &n)) { r[0] += 100; canSend(id + 1, r, n); } else delay(1); }
`;
  const UART_PICO = `# UART0 on GP0 (TX) / GP1 (RX) to a CP2102N USB-serial adapter: type in its terminal
from machine import UART, Pin
import time
u = UART(0, baudrate=115200, tx=Pin(0), rx=Pin(1))
u.write("hello from the Pico\\n")
while True:
    if u.any():
        s = u.read()
        print("got", s)
        u.write(b"echo: " + s)
    time.sleep_ms(20)
`;

  const FOC_ESP = `// Field-oriented control (FOC) of a BLDC motor: ESP32-S3 + DRV8313 + AS5600
// Motor: StepperOnline 42BSB81-48-01 (48 V, 60 W, 4 pole pairs, 4.03 ohm per phase)
// Flash with the Arduino IDE (board "ESP32S3 Dev Module", arduino-esp32 core 3.x). No libraries
// besides Wire: every step of FOC is below. Speed: a 10k potentiometer (3.3 V - wiper on IO2 - GND):
// centre = stop, turn either way for up to 3000 rpm forwards or backwards. Serial 115200 prints
// target rpm, rpm, i_q and VM; "i 1.0" = current limit 1.0 A, "r" = clear a driver fault.
//
// Voltage-mode FOC: the winding is 4 ohm, so the firmware sets the current through Ohm's law,
//   u_q = R i_q + K_e w + w_e L i_d   (resistor drop + back-EMF + cross-coupling)
//   u_d = R i_d - w_e L i_q
// No current sensors are needed. Torque = 1.5 K_e i_q. Braking adds i_d (no torque) so the energy
// heats the winding instead of pumping the supply up.
#include <Wire.h>

// ---- pins (ESP32-S3-DevKitC-1)
const int PIN_U = 4, PIN_V = 5, PIN_W = 6;  // DRV8313 IN1, IN2, IN3: PWM
const int PIN_EN = 7;        // DRV8313 EN1 + EN2 + EN3 (tied together)
const int PIN_NRESET = 11;   // DRV8313 nRESET: a low pulse clears a fault
const int PIN_NFAULT = 12;   // DRV8313 nFAULT: open drain, 10k pull-up to 3.3 V
const int PIN_VBUS = 1;      // VM through 100k / 5.1k: 48 V -> 2.33 V
const int PIN_POT = 2;       // speed potentiometer wiper (ADC1)
const int PIN_SDA = 8, PIN_SCL = 9;   // AS5600 (DIR tied to GND)

// ---- motor (R and poles from the datasheet, K_e from the 4100 rpm no-load speed at 48 V)
const int   POLE_PAIRS = 4;
const float R_PH = 4.03;     // ohm per phase (multimeter: line-to-line / 2)
const float L_PH = 0.003;    // H per phase (typical; an LCR meter gives yours)
const float KE   = 0.0645;   // V per rad/s, peak phase back-EMF
const float KT   = 1.5 * KE; // N.m per A of i_q

// ---- limits
float I_LIMIT = 1.5;             // A peak. DRV8313 trips at 3 A; motor rated 0.19 N.m = 1.96 A
const float I_BRAKE = 0.3;       // A: most braking i_q
const float VBUS_BRAKE = 52.0;   // V: no braking above this (backstop: the supply cannot absorb energy)
const float VBUS_TRIP = 57.0;    // V: switch off. DRV8313: 60 V max, 65 V absolute maximum
const float VBUS_MIN = 20.0;     // V: below this the supply is missing or sagging
const float V_ALIGN = 3.0;       // V for the alignment (0.74 A)
const float ACCEL = 1500.0;      // rad/s^2 speed ramp (about 14000 rpm per second; needs ~0.25 A with no load)
const float RPM_MAX = 3000.0;    // pot fully over: rated speed
const float POT_DEAD = 0.06;     // +-6 % of travel around the centre is "stop"
const float KP = 0.015;          // A per rad/s (speed loop; raise for a heavier load)
const float KI = 0.3;            // A per rad
const int PWM_FREQ = 25000, PWM_BITS = 11, PWM_TOP = 2047;   // 25 kHz: inaudible

float vbus = 48.0, zeroEl = 0.0, dirS = 1.0;
float angPrev = 0.0, wFilt = 0.0, target = 0.0, wRef = 0.0, integ = 0.0, iq = 0.0, id = 0.0;
float potMv = 1650.0;
unsigned long tPrev = 0, tSlow = 0, tPrint = 0, tPot = 0;
bool running = false;

int readRaw() {                 // AS5600 RAW ANGLE, registers 0x0C-0x0D, 12 bits
  Wire.beginTransmission(0x36);
  Wire.write(0x0C);
  if (Wire.endTransmission(false) != 0) return -1;
  if (Wire.requestFrom(0x36, 2) != 2) return -1;
  int hi = Wire.read();
  int lo = Wire.read();
  return ((hi << 8) | lo) & 0x0FFF;
}
float mechAngle() { int r = readRaw(); if (r < 0) return angPrev; return r * (2.0 * PI / 4096.0); }
float wrapPi(float a) { while (a > PI) a -= 2.0 * PI; while (a < -PI) a += 2.0 * PI; return a; }
float elAngle(float m) { return wrapPi(dirS * POLE_PAIRS * m - zeroEl); }

void setPwm(float a, float b, float c) {     // duties 0..1
  ledcWrite(PIN_U, (int)(constrain(a, 0.0, 1.0) * PWM_TOP));
  ledcWrite(PIN_V, (int)(constrain(b, 0.0, 1.0) * PWM_TOP));
  ledcWrite(PIN_W, (int)(constrain(c, 0.0, 1.0) * PWM_TOP));
}

// Voltage vector (u_d, u_q) in rotor axes at electrical angle el -> three duties (space-vector PWM)
void setPhaseVoltage(float uq, float ud, float el) {
  float umax = 0.96 * vbus / sqrt(3.0);          // largest sine (phase peak) SVPWM can make
  float mag = sqrt(uq * uq + ud * ud);
  if (mag > umax) { uq *= umax / mag; ud *= umax / mag; }
  float c = cos(el), s = sin(el);
  float ua = ud * c - uq * s;                    // inverse Park: rotor axes -> stator (alpha, beta)
  float ub = ud * s + uq * c;
  float va = ua;                                 // inverse Clarke: (alpha, beta) -> phases U, V, W
  float vb = -0.5 * ua + 0.8660254 * ub;
  float vc = -0.5 * ua - 0.8660254 * ub;
  float mid = (max(va, max(vb, vc)) + min(va, min(vb, vc))) / 2.0;   // min-max injection = SVPWM
  setPwm(0.5 + (va - mid) / vbus, 0.5 + (vb - mid) / vbus, 0.5 + (vc - mid) / vbus);
}

void driverOn(bool on) { digitalWrite(PIN_EN, on ? HIGH : LOW); if (!on) setPwm(0.5, 0.5, 0.5); running = on; }

float readVbus() { return analogReadMilliVolts(PIN_VBUS) * (105.1 / 5.1) / 1000.0; }

// Find where electrical angle 0 is on the sensor, which way it counts, and check the pole pairs (0.3 s)
bool align() {
  Serial.println("aligning the sensor...");
  driverOn(true);
  for (int k = 1; k <= 10; k++) { setPhaseVoltage(0, V_ALIGN * k / 10, 0); delay(5); }   // ramp up a field on phase U
  delay(80);                                                                              // the rotor settles there
  float m0 = mechAngle();
  for (int k = 1; k <= 40; k++) { setPhaseVoltage(0, V_ALIGN, 2.0 * PI * k / 40); delay(2); }   // drag it one electrical turn forwards
  delay(80);
  float m1 = mechAngle();                        // the field is back at electrical angle 0
  float moved = wrapPi(m1 - m0);                 // one electrical turn = 1/POLE_PAIRS of a revolution
  if (fabs(moved) < 0.05) { Serial.println("ALIGN FAILED: the rotor did not move. Check VM, the phase wires and EN."); driverOn(false); return false; }
  dirS = moved > 0 ? 1.0 : -1.0;
  Serial.print("sensor direction "); Serial.print(dirS > 0 ? "+" : "-");
  Serial.print(", pole pairs measured "); Serial.println(2.0 * PI / fabs(moved), 2);
  zeroEl = wrapPi(dirS * POLE_PAIRS * m1);
  setPhaseVoltage(0, 0, 0);
  angPrev = m1;
  return true;
}

// Speed from the potentiometer: centre = stop, either end = RPM_MAX forwards or backwards.
// 1650 +- 1400 mV spans the travel (the ESP32-S3 ADC reads up to about 3.1 V; the ends are clamped).
float potTarget() {
  float x = constrain((potMv - 1650.0) / 1400.0, -1.0, 1.0);
  if (fabs(x) < POT_DEAD) return 0.0;
  float rpm = (fabs(x) - POT_DEAD) / (1.0 - POT_DEAD) * RPM_MAX;
  return (x > 0 ? rpm : -rpm) * 2.0 * PI / 60.0;
}

void serialCommands() {
  if (Serial.available() <= 0) return;
  char c = Serial.read();
  if (c == 'i') { I_LIMIT = constrain(Serial.parseFloat(), 0.0, 2.5); Serial.print("current limit A "); Serial.println(I_LIMIT, 2); }
  else if (c == 'r') { digitalWrite(PIN_NRESET, LOW); delay(1); digitalWrite(PIN_NRESET, HIGH); Serial.println("driver reset"); driverOn(true); }
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_EN, OUTPUT); digitalWrite(PIN_EN, LOW);
  pinMode(PIN_NRESET, OUTPUT); digitalWrite(PIN_NRESET, HIGH);
  pinMode(PIN_NFAULT, INPUT);
  ledcAttach(PIN_U, PWM_FREQ, PWM_BITS);
  ledcAttach(PIN_V, PWM_FREQ, PWM_BITS);
  ledcAttach(PIN_W, PWM_FREQ, PWM_BITS);
  setPwm(0.5, 0.5, 0.5);
  Wire.begin(PIN_SDA, PIN_SCL);
  Wire.setClock(400000);
  delay(50);
  vbus = readVbus();
  Serial.print("VM = "); Serial.print(vbus, 1); Serial.println(" V");
  if (readRaw() < 0) { Serial.println("AS5600 not found: check SDA/SCL, 3.3 V and the pull-ups"); while (true) delay(1000); }
  if (vbus < VBUS_MIN || vbus > VBUS_TRIP) { Serial.println("VM out of range: not starting"); while (true) delay(1000); }
  if (!align()) { while (true) delay(1000); }
  potMv = analogReadMilliVolts(PIN_POT);
  tPrev = micros(); tSlow = tPrev; tPot = millis();
  Serial.println("rpm_target rpm i_q_A vbus_V");
}

void loop() {
  unsigned long now = micros();
  float dt = (now - tPrev) * 1e-6;
  tPrev = now;
  if (dt <= 0 || dt > 0.01) dt = 1e-4;

  // 1. rotor angle and speed
  float m = mechAngle();
  float w = dirS * wrapPi(m - angPrev) / dt;      // mechanical rad/s
  angPrev = m;
  wFilt += (w - wFilt) * min(1.0, dt / 0.004);    // 4 ms low-pass: the angle steps are 1.5 mrad

  // 2. every millisecond: protection, speed ramp, speed PI -> i_q
  if (now - tSlow >= 1000) {
    float dts = (now - tSlow) * 1e-6;
    tSlow = now;
    vbus = 0.8 * vbus + 0.2 * readVbus();
    if (running && digitalRead(PIN_NFAULT) == LOW) { driverOn(false); Serial.println("DRIVER FAULT (over-current): send r to reset"); }
    if (running && (vbus > VBUS_TRIP || vbus < VBUS_MIN)) { driverOn(false); Serial.print("VM out of range, stopped: "); Serial.println(vbus, 1); }
    serialCommands();
    if (millis() - tPot >= 20) { tPot = millis(); potMv += 0.5 * (analogReadMilliVolts(PIN_POT) - potMv); target = potTarget(); }   // pot every 20 ms, smoothed
    float step = ACCEL * dts;
    wRef += constrain(target - wRef, -step, step);
    float e = wRef - wFilt;
    integ += KI * e * dts;
    float lo = -I_LIMIT, hi = I_LIMIT;
    float brake = vbus > VBUS_BRAKE ? 0.0 : I_BRAKE;   // braking pumps energy into the supply
    if (wFilt > 10) lo = -brake;
    if (wFilt < -10) hi = brake;
    float want = KP * e + integ;
    iq = constrain(want, lo, hi);
    if (want != iq) integ = iq - KP * e;              // anti-windup: hold the integrator at the limit
    // Braking (i_q against the speed) turns K_T i_q w of mechanical power into electrical power. Add i_d
    // so the copper loss 1.5 R (i_d^2 + i_q^2) takes all of it: the supply gets nothing back.
    id = 0.0;
    float pBrake = -KT * iq * wFilt;
    if (pBrake > 0) id = min(sqrt(max(0.0, pBrake / (1.5 * R_PH) - iq * iq)), sqrt(max(0.0, I_LIMIT * I_LIMIT - iq * iq)));
    if (!running) { integ = 0; iq = 0; id = 0; }
  }

  // 3. FOC: voltages in rotor axes, rotated to the rotor's electrical angle
  float we = POLE_PAIRS * wFilt;                     // electrical rad/s
  float el = elAngle(m) + we * (0.5 * dt + 0.0001);  // the angle was read ~0.1 ms ago and this voltage holds for one loop (dt): aim at its middle
  if (running) setPhaseVoltage(R_PH * iq + KE * wFilt + we * L_PH * id, R_PH * id - we * L_PH * iq, el);

  // 4. report
  if (millis() - tPrint > 50) {
    tPrint = millis();
    Serial.print(wRef * 60.0 / (2.0 * PI), 0); Serial.print(" ");
    Serial.print(wFilt * 60.0 / (2.0 * PI), 0); Serial.print(" ");
    Serial.print(iq, 3); Serial.print(" ");
    Serial.println(vbus, 1);
  }
}
`;

  /* ------------------------------------------------------------ examples */
  ex("blink", { title: "Blink an LED (Uno, Arduino)", lvl: "Start here", desc: "Digital output, current-limiting resistor: I = (5 V − V_F) / R ≈ (5 − 2) / 330 ≈ 9 mA.",
    parts: [pt("U1", "UNO", { D13: "LED_A", GND: "GND" }, { lang: "ino", code: BLINK_UNO }, [0, 0]), pt("R1", "R", { 1: "LED_A", 2: "LED_R" }, { R: "330" }, [2, 0]), pt("D1", "LED", { A: "LED_R", K: "GND" }, { color: "red" }, [3, 0]), pt("G1", "GND", { G: "GND" }, {}, [3, 1])], probes: ["LED_A"] });
  ex("button", { title: "Button and debounce (Pico 2, MicroPython)", lvl: "Start here", desc: "Input with the internal pull-up: the pin reads 1 until the button connects it to GND. Contacts bounce for ~2 ms: the code waits 30 ms after an edge. Press Run, then tap S1.",
    parts: [pt("U1", "PICO2", { GP14: "BTN", GP15: "LEDA", GND: "GND" }, { lang: "py", code: BUTTON_PICO }, [0, 0]), pt("S1", "BTN", { 1: "BTN", 2: "GND" }, { bounce: "2" }, [2, 0]), pt("R1", "R", { 1: "LEDA", 2: "LEDR" }, { R: "220" }, [2, 1]), pt("D1", "LED", { A: "LEDR", K: "GND" }, { color: "green" }, [3, 1]), pt("G1", "GND", { G: "GND" }, {}, [3, 2])], probes: ["BTN", "LEDA"] });
  ex("pot", { title: "Potentiometer → ADC → PWM (ESP32-S3)", lvl: "Start here", desc: "A divider gives 0–3.3 V; the 12-bit ADC reads it; the LED brightness follows through PWM. The raw ESP32 ADC is not linear: compare the naive conversion with analogReadMilliVolts().",
    parts: [pt("U1", "ESP32S3", { IO4: "WIPER", IO5: "PWM", "3V3": "V33", GND: "GND" }, { lang: "ino", code: POT_ESP }, [0, 0]), pt("RV1", "POT", { 1: "V33", W: "WIPER", 3: "GND" }, { R: "10k", pos: "60" }, [2, 0]), pt("R1", "R", { 1: "PWM", 2: "LR" }, { R: "220" }, [2, 1]), pt("D1", "LED", { A: "LR", K: "GND" }, { color: "blue" }, [3, 1]), pt("G1", "GND", { G: "GND" }, {}, [3, 2])], probes: ["WIPER", "PWM"] });
  ex("imu", { title: "Tilt with an MPU-6050 (ESP32-S3, I2C)", lvl: "Sensors", desc: "I2C needs pull-ups to 3.3 V. The chip starts asleep: write 0 to PWR_MGMT_1. Pitch = atan2(−a_x, √(a_y² + a_z²)). Move the Pitch and Roll sliders of U2 while it runs.",
    parts: [pt("U1", "ESP32S3", { IO8: "SDA", IO9: "SCL", "3V3": "V33", GND: "GND" }, { lang: "ino", code: IMU_ESP }, [0, 0]), pt("R1", "R", { 1: "V33", 2: "SDA" }, { R: "4.7k" }, [2, 0]), pt("R2", "R", { 1: "V33", 2: "SCL" }, { R: "4.7k" }, [2, 1]), pt("U2", "MPU6050", { VCC: "V33", GND: "GND", SDA: "SDA", SCL: "SCL", AD0: "GND" }, { pitch: "20", roll: "-10" }, [3, 0]), pt("G1", "GND", { G: "GND" }, {}, [3, 2])] });
  ex("weather", { title: "Weather station: BME280 (Pico 2, MicroPython)", lvl: "Sensors", desc: "Raw ADC values are turned into °C, hPa and %RH with the calibration constants stored in the chip and the chip's compensation formulas. Change Altitude, Temperature and Humidity on U2.",
    parts: [pt("U1", "PICO2", { GP4: "SDA", GP5: "SCL", "3V3": "V33", GND: "GND" }, { lang: "py", code: BME_PICO }, [0, 0]), pt("R1", "R", { 1: "V33", 2: "SDA" }, { R: "4.7k" }, [2, 0]), pt("R2", "R", { 1: "V33", 2: "SCL" }, { R: "4.7k" }, [2, 1]), pt("U2", "BME280", { VDD: "V33", VDDIO: "V33", GND: "GND", SDI: "SDA", SCK: "SCL", SDO: "GND" }, { alt: "250", T: "21", rh: "48" }, [3, 0]), pt("G1", "GND", { G: "GND" }, {}, [3, 2])] });
  ex("ds18b20", { title: "1-Wire thermometer: DS18B20 (Pico 2)", lvl: "Sensors", desc: "One data wire with a 4.7 kΩ pull-up. Reset, skip ROM, convert (750 ms at 12 bits), read the scratchpad. The first read after power-up gives 85 °C.",
    parts: [pt("U1", "PICO2", { GP16: "DQ", "3V3": "V33", GND: "GND" }, { lang: "py", code: DS_PICO }, [0, 0]), pt("R1", "R", { 1: "V33", 2: "DQ" }, { R: "4.7k" }, [2, 0]), pt("U2", "DS18B20", { VDD: "V33", GND: "GND", DQ: "DQ" }, { T: "23.5" }, [3, 0]), pt("G1", "GND", { G: "GND" }, {}, [3, 1])] });
  ex("hbridge", { title: "DC motor with a DRV8833 H-bridge (Pico 2)", lvl: "Motors", desc: "Two PWM inputs per motor: IN1 PWM / IN2 low = forward, the reverse for backwards. The motor follows V = R i + L di/dt + K_e ω and J dω/dt = K_t i − b ω − τ_load.",
    parts: [pt("U1", "PICO2", { GP10: "AIN1", GP11: "AIN2", "3V3": "V33", GND: "GND" }, { lang: "py", code: MOTOR_PICO }, [0, 0]), pt("U2", "DRV8833", { AIN1: "AIN1", AIN2: "AIN2", AOUT1: "MA", AOUT2: "MB", VM: "VM", GND: "GND", nSLEEP: "V33" }, {}, [2, 0]), pt("M1", "MOTOR", { "+": "MA", "-": "MB" }, { model: "130 hobby motor (3–6 V)" }, [3, 0]), pt("B1", "PSU", { "+": "VM", "-": "GND" }, { V: "5", I: "2" }, [2, 2]), pt("G1", "GND", { G: "GND" }, {}, [3, 2])], probes: ["MA", "MB"] });
  ex("pid", { title: "PID speed control: L298N + encoder (ESP32-S3)", lvl: "Motors", desc: "A 100 Hz loop measures rpm from encoder interrupts and sets the PWM duty with a PI controller with anti-windup. Edit kp and ki in the code and watch the step response.",
    parts: [pt("U1", "ESP32S3", { IO5: "ENA", IO6: "IN1", IO7: "IN2", IO15: "EA", IO16: "EB", "3V3": "V33", GND: "GND" }, { lang: "ino", code: PID_ESP }, [0, 0]), pt("U2", "L298N", { ENA: "ENA", IN1: "IN1", IN2: "IN2", OUT1: "M1", OUT2: "M2", VS: "V12", GND: "GND", "5V": "V5" }, {}, [2, 0]),
      pt("M1", "MOTOR", { "+": "M1", "-": "M2" }, { model: "Pololu 37D 12 V 30:1 (encoder)" }, [3, 0]), pt("E1", "ENC", { A: "EA", B: "EB", VCC: "V33", GND: "GND" }, { ppr: "12", shaft: "M1" }, [3, 1]), pt("B1", "PSU", { "+": "V12", "-": "GND" }, { V: "12", I: "6" }, [2, 2]), pt("G1", "GND", { G: "GND" }, {}, [3, 2])] });
  ex("servo", { title: "Servo through a PCA9685 (Uno, I2C)", lvl: "Motors", desc: "The PCA9685 makes 50 Hz pulses on its own; the Uno only writes the pulse width once. 0.5 ms = 0°, 2.4 ms = 180° for an SG90. The servo has its own 5 V supply.",
    parts: [pt("U1", "UNO", { A4: "SDA", A5: "SCL", "5V": "V5", GND: "GND" }, { lang: "ino", code: SERVO_UNO }, [0, 0]), pt("U2", "PCA9685", { VCC: "V5", GND: "GND", SDA: "SDA", SCL: "SCL", OE: "GND", PWM0: "SIG", "V+": "VS" }, {}, [2, 0]), pt("R1", "R", { 1: "V5", 2: "SDA" }, { R: "4.7k" }, [2, 2]), pt("R2", "R", { 1: "V5", 2: "SCL" }, { R: "4.7k" }, [3, 2]),
      pt("SV1", "SERVO", { GND: "GND", "V+": "VS", SIG: "SIG" }, { model: "SG90" }, [3, 0]), pt("B1", "PSU", { "+": "VS", "-": "GND" }, { V: "5", I: "2" }, [3, 1]), pt("G1", "GND", { G: "GND" }, {}, [4, 2])], probes: ["SIG"] });
  ex("ne555", { title: "555 astable at 1 kHz (no code)", lvl: "Analog", desc: "f = 1.44 / ((R1 + 2 R2) C) = 1.44 / ((1 k + 13.6 k) · 100 nF) ≈ 986 Hz, duty (R1 + R2)/(R1 + 2 R2) ≈ 53 %. Probe OUT and CT.",
    parts: [pt("B1", "PSU", { "+": "V5", "-": "GND" }, { V: "5" }, [0, 0]), pt("R1", "R", { 1: "V5", 2: "DIS" }, { R: "1k" }, [1, 0]), pt("R2", "R", { 1: "DIS", 2: "CT" }, { R: "6.8k" }, [1, 1]), pt("C1", "C", { 1: "CT", 2: "GND" }, { C: "100n" }, [1, 2]),
      pt("U1", "NE555", { VCC: "V5", GND: "GND", RESET: "V5", TRIG: "CT", THRES: "CT", DISCH: "DIS", OUT: "OUT", CTRL: "CV" }, {}, [2, 0]), pt("C2", "C", { 1: "CV", 2: "GND" }, { C: "10n" }, [2, 2]), pt("R3", "R", { 1: "OUT", 2: "LA" }, { R: "330" }, [3, 0]), pt("D1", "LED", { A: "LA", K: "GND" }, { color: "yellow" }, [4, 0]), pt("G1", "GND", { G: "GND" }, {}, [4, 2])], probes: ["OUT", "CT"] });
  ex("shifter", { title: "5 V Uno ↔ 3.3 V sensor through a TXS0108E", lvl: "Logic levels", desc: "The Uno's I2C pins have pull-ups to 5 V; a 3.3 V sensor connected directly is damaged (try it: delete U3 and connect SDA/SCL straight to U2). The TXS0108E passes the signals and keeps each side at its own voltage.",
    parts: [pt("U1", "UNO", { A4: "SDA5", A5: "SCL5", "5V": "V5", "3V3": "V33", GND: "GND" }, { lang: "ino", code: SHIFT_UNO }, [0, 0]), pt("U3", "TXS0108E", { B1: "SDA5", B2: "SCL5", A1: "SDA3", A2: "SCL3", VCCA: "V33", VCCB: "V5", OE: "V33", GND: "GND" }, {}, [2, 0]),
      pt("U2", "MPU6050", { VCC: "V33", GND: "GND", SDA: "SDA3", SCL: "SCL3", AD0: "GND" }, {}, [3, 0]), pt("G1", "GND", { G: "GND" }, {}, [3, 2])] });
  ex("stepper", { title: "Stepper motor with an A4988 (Uno)", lvl: "Motors", desc: "Each STEP pulse moves one step (1.8° in full-step mode). VREF sets the coil current: I_max = VREF / (8 R_sense). The driver needs its 12 V motor supply and 5 V logic.",
    parts: [pt("U1", "UNO", { D3: "STEP", D4: "DIR", "5V": "V5", GND: "GND" }, { lang: "ino", code: STEP_UNO }, [0, 0]), pt("U2", "A4988", { STEP: "STEP", DIR: "DIR", VDD: "V5", GND: "GND", GND2: "GND", VMOT: "V12", "1A": "A1", "1B": "B1", "2A": "A2", "2B": "B2", SLEEP: "V5", RESET: "V5" }, { Vref: "0.6" }, [2, 0]),
      pt("M1", "STEPPER", { "A+": "A1", "A-": "B1", "B+": "A2", "B-": "B2" }, { model: "NEMA 17 (1.8°, 1.5 A)" }, [3, 0]), pt("B1", "PSU", { "+": "V12", "-": "GND" }, { V: "12", I: "2" }, [2, 2]), pt("G1", "GND", { G: "GND" }, {}, [3, 2])] });
  ex("sonar", { title: "Ultrasonic distance: HC-SR04 (Uno)", lvl: "Sensors", desc: "A 10 µs trigger pulse; the echo pin stays high for the round-trip time: d = v t / 2 with v = 343 m/s. Change the distance on U2.",
    parts: [pt("U1", "UNO", { D9: "TRIG", D10: "ECHO", "5V": "V5", GND: "GND" }, { lang: "ino", code: SONAR_UNO }, [0, 0]), pt("U2", "HCSR04", { VCC: "V5", TRIG: "TRIG", ECHO: "ECHO", GND: "GND" }, { d: "42" }, [2, 0]), pt("G1", "GND", { G: "GND" }, {}, [2, 1])], probes: ["TRIG", "ECHO"] });
  ex("can", { title: "CAN bus: two nodes with MCP2515 modules", lvl: "Buses", desc: "Node A sends 0x123 every 200 ms; node B answers with 0x124 and the data + 100. A CAN frame only succeeds when another node acknowledges it and the bus has its two 120 Ω terminators (J1 on each module).",
    parts: [pt("U1", "UNO", { "5V": "V5", GND: "GND", D10: "CSA", D11: "MOSIA", D12: "MISOA", D13: "SCKA" }, { lang: "ino", code: CAN_A }, [0, 0]), pt("MA", "MCP2515MOD", { VCC: "V5", GND: "GND", CS: "CSA", SO: "MISOA", SI: "MOSIA", SCK: "SCKA", CANH: "CANH", CANL: "CANL" }, {}, [2, 0]),
      pt("MB", "MCP2515MOD", { VCC: "V5B", GND: "GND", CS: "CSB", SO: "MISOB", SI: "MOSIB", SCK: "SCKB", CANH: "CANH", CANL: "CANL" }, {}, [3, 0]), pt("U9", "UNO", { "5V": "V5B", GND: "GND", D10: "CSB", D11: "MOSIB", D12: "MISOB", D13: "SCKB" }, { lang: "ino", code: CAN_B }, [5, 0]), pt("G1", "GND", { G: "GND" }, {}, [3, 2])] });
  ex("uart", { title: "UART to a PC terminal (Pico 2 + CP2102N)", lvl: "Buses", desc: "TX of one side goes to RX of the other. Type in the CP2102N's terminal field (U2 → 'Type in the PC terminal'); the Pico echoes it back.",
    parts: [pt("U1", "PICO2", { GP0: "TX", GP1: "RX", GND: "GND" }, { lang: "py", code: UART_PICO }, [0, 0]), pt("U2", "CP2102N", { TXD: "RX", RXD: "TX", GND: "GND" }, {}, [2, 0]), pt("G1", "GND", { G: "GND" }, {}, [2, 1])] });

  const LCD_UNO = `// 16×2 LCD with an I2C backpack (PCF8574 at 0x27)
#include <Wire.h>
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);   // address, columns, rows
byte degree[8] = {0b01100, 0b10010, 0b10010, 0b01100, 0, 0, 0, 0};

void setup() {
  lcd.init();              // starts Wire and wakes the HD44780 in 4-bit mode
  lcd.backlight();
  lcd.createChar(0, degree);
  lcd.setCursor(0, 0);
  lcd.print("Hello, Circuit!");
}

void loop() {
  int raw = analogRead(A0);              // the pot: 0..1023
  float t = raw * 40.0 / 1023.0;         // pretend it is 0..40 degrees
  lcd.setCursor(0, 1);
  lcd.print("T = ");
  lcd.print(t, 1);
  lcd.write(0);                          // the custom degree sign
  lcd.print("C    ");                    // spaces wipe old digits
  delay(200);
}
`;
  const NEO_PICO = `# NeoPixel rainbow on 12 LEDs (WS2812B, GRB) from GP0
import machine, neopixel, time

N = 12
np = neopixel.NeoPixel(machine.Pin(0), N)

def wheel(h):              # 0..255 -> (r, g, b) around the colour wheel
    h = h % 256
    if h < 85:
        return (255 - h * 3, h * 3, 0)
    if h < 170:
        h -= 85
        return (0, 255 - h * 3, h * 3)
    h -= 170
    return (h * 3, 0, 255 - h * 3)

step = 0
while True:
    for i in range(N):
        r, g, b = wheel(i * 256 // N + step)
        np[i] = (r // 4, g // 4, b // 4)   # quarter brightness: about 0.2 A
    np.write()
    step += 8
    time.sleep_ms(50)
`;
  ex("lcd", { title: "16×2 LCD over I2C (Uno, Arduino)", lvl: "Displays", desc: "The backpack's PCF8574 drives the LCD's RS, E, backlight and four data lines; LiquidCrystal_I2C sends each character as two 4-bit halves, each latched by a pulse on E. Turn R1 to change the reading; change the contrast pot on the LCD (inspector) if the text is faint. Wrong address (0x3F)? The status bar says so.",
    parts: [pt("U1", "UNO", { A4: "SDA", A5: "SCL", A0: "POT", "5V": "V5", GND: "GND" }, { lang: "ino", code: LCD_UNO }, [0, 0]), pt("D1", "LCD_I2C", { VCC: "V5", GND: "GND", SDA: "SDA", SCL: "SCL" }, {}, [2, 0]),
      pt("R1", "POT", { 1: "V5", W: "POT", 3: "GND" }, { R: "10k", pos: 55 }, [2, 2]), pt("G1", "GND", { G: "GND" }, {}, [3, 2])] });
  ex("neopixel", { title: "NeoPixel rainbow (Pico 2, MicroPython)", lvl: "Displays", desc: "Each LED takes 24 bits (green, red, blue) and passes the rest on. 12 LEDs at full white would draw 12 × 60 mA = 0.72 A, so the strip has its own 5 V supply sharing GND with the Pico, and a 330 Ω resistor in the data line. The Pico's 3.3 V high is just under the strip's 3.5 V threshold: the note says how to fix it.",
    parts: [pt("U1", "PICO2", { GP0: "D0", GND: "GND" }, { lang: "py", code: NEO_PICO }, [0, 0]), pt("R1", "R", { 1: "D0", 2: "DIN" }, { R: "330" }, [1, 1]), pt("S1", "NEOSTRIP", { "5V": "V5", DIN: "DIN", GND: "GND" }, { n: "12" }, [2, 0]),
      pt("B1", "PSU", { "+": "V5", "-": "GND" }, { V: "5", I: "2" }, [2, 2]), pt("G1", "GND", { G: "GND" }, {}, [3, 2])] });

  const DIRTY_THIEF = `/*
  DIRTY THIEF - game code (MECH 207)       Board: Arduino UNO R4 WiFi   Library: Servo (built in)
  Pins are the same as your Test 8:
    D6 buzzer | D7 IN1 | D8 IN2 | D9 ENA | D10 head servo | D2 not used (ignored)
    A0 arm pot | A1 coin-insert sensor (coin passes by) | A2 coin-stolen sensor (pedestal) | A3 PIR signal

  Game (your flowchart):
    SETUP -> RESET (arm to home, or 1.5 s) -> IDLE (wait for a coin through the slot)
    -> GUARDING (head sweeps HEAD_MIN..HEAD_MAX, faster while the PIR sees motion)
    -> coin taken: head angle > CRITICAL_ANGLE = WIN (guard was looking away)
                   head angle <= CRITICAL_ANGLE = LOSE (arm swipes down + scream)
    -> RESET

  Serial Monitor 115200 baud. Commands (type, then Enter):
    w = print number of WINs and LOSEs       b = mute / unmute buzzer
    s = STOP everything (motor off, servo limp, buzzer off) / s again = resume     ? = help
*/
#include <Servo.h>

// =============================================================================
//  ADJUSTABLE SETTINGS  (your requirement values)
// =============================================================================
// Coin STOLEN (pedestal sensor, A2). The coin covering the sensor makes the reading LOW.
const int  COIN_STOLEN_THR     = 200;   // coin present when A2 < 200, STOLEN when A2 > 200
const bool STOLEN_WHEN_ABOVE   = true;  // set false if the reading goes DOWN when the coin is lifted
const unsigned long STOLEN_CONFIRM_MS = 100;  // reading must stay past the threshold this long (ignores flicker)

// Coin INSERT (sensor A1, the coin passes by it). The coin blocks the light -> A1 drops.
const int  COIN_INSERT_THR     = 400;   // coin inserted when A1 < 400

// Head servo limits
const int  HEAD_MIN            = 20;    // deg, facing the coin
const int  HEAD_MAX            = 180;   // deg, facing away from the coin
const int  HEAD_IDLE           = HEAD_MAX; // where the head waits in IDLE / starts guarding

// Critical angle: angle > this when the coin is taken = WIN; angle <= this = LOSE
const int  CRITICAL_ANGLE      = 100;   // deg

// Potentiometer (arm, A0)
const int  POT_ZERO            = 900;   // arm home / rest (facing forward)
const int  POT_STRIKE          = 730;   // LOSE swipe goes down to this reading
const int  POT_LIMIT_DOWN      = 512;   // arm pointing straight down - never drive past this
const int  POT_TOL             = 15;    // "close enough" band around POT_ZERO when homing

// Head speed
const unsigned long HEAD_BASE_MS = 18;  // ms per degree, normal sweep
const float SPEED_SCALE        = 1.5;   // while PIR sees motion the head turns 1.5x faster (head only)

// Arm motor (same as your test: Fwd = IN1 HIGH = UP, Back = IN2 HIGH = DOWN)
const int  PWM_DOWN            = 150;   // swipe down
const int  PWM_RETURN          = 150;   // return up to home
const int  PWM_MAX             = 200;   // hard cap, as in your test
const unsigned long ARM_TIMEOUT_MS = 1500;  // max drive time for a swipe or a homing move

// Timing
const unsigned long WIN_LOOK_AWAY_MS = 2000; // WIN: guard looks away this long
const unsigned long LOSE_HOLD_MS     = 400;  // LOSE: pause at the bottom of the swipe
const unsigned long STATUS_PRINT_MS  = 500;  // game-state line print rate
const unsigned long PIR_WARMUP_MS    = 10000;// PIR settles ~10 s after power-up
const int  PIR_THR                   = 307;  // A3 counts (PIR HIGH = 3.0 V = ~614)

// Buzzer sounds
const unsigned int  BEEP_HZ = 1000;  const unsigned long BEEP_MS = 200;          // coin inserted
const unsigned int  SCREAM_START_HZ = 600, SCREAM_END_HZ = 3200;
const unsigned long SCREAM_MS = 900;                                               // LOSE
const unsigned int  WIN_HZ = 300;    const unsigned long WIN_TONE_MS = 600;       // WIN (low tone)
// =============================================================================

// ---- Pins (same as Test 8) ----
const uint8_t PIN_BUZZ = 6, PIN_IN1 = 7, PIN_IN2 = 8, PIN_ENA = 9, PIN_SERVO = 10;
const uint8_t PIN_POT = A0, PIN_PIR = A3;
const uint8_t PIN_INSERT = A1;   // coin-insert sensor (the coin passes by it)  - swap with PIN_STOLEN if needed
const uint8_t PIN_STOLEN = A2;   // coin-stolen sensor (coin sits on it on the pedestal)

enum GameState { S_RESET, S_IDLE, S_GUARDING, S_WIN, S_LOSE };
GameState state = S_RESET;
bool entered = true;                  // true on the first loop pass of a new state
unsigned long stateStart = 0;

Servo head;
int  angle = HEAD_IDLE, sweepDir = -1;
unsigned long lastStep = 0, lastStatus = 0;
bool motion = false;
bool coinSeen = false;                // coin seen sitting on the pedestal during GUARDING
unsigned long pastThrSince = 0;       // when A1 first went past the stolen threshold
int  takenAngle = 0;
int  losePhase = 0;
unsigned long phaseStart = 0;
unsigned int wins = 0, losses = 0;
bool stopped = false;                 // 's' command

// ---------------- Motor ----------------
void motorStop() { analogWrite(PIN_ENA, 0); digitalWrite(PIN_IN1, LOW); digitalWrite(PIN_IN2, LOW); }
void armUp(int pwm)   { digitalWrite(PIN_IN1, HIGH); digitalWrite(PIN_IN2, LOW);  analogWrite(PIN_ENA, constrain(pwm, 0, PWM_MAX)); }
void armDown(int pwm) { digitalWrite(PIN_IN1, LOW);  digitalWrite(PIN_IN2, HIGH); analogWrite(PIN_ENA, constrain(pwm, 0, PWM_MAX)); }

// ---------------- Buzzer (non-blocking) ----------------
bool muted = false;
uint8_t buzzMode = 0;                 // 0 off, 1 beep, 2 scream, 3 win tone
unsigned long buzzStart = 0;
void sound(uint8_t mode) {
  buzzMode = mode; buzzStart = millis();
  if (muted) { noTone(PIN_BUZZ); return; }
  if (mode == 1) tone(PIN_BUZZ, BEEP_HZ);
  if (mode == 2) tone(PIN_BUZZ, SCREAM_START_HZ);
  if (mode == 3) tone(PIN_BUZZ, WIN_HZ);
}
void updateBuzzer(unsigned long now) {
  if (buzzMode == 0) return;
  unsigned long t = now - buzzStart;
  unsigned long len = buzzMode == 1 ? BEEP_MS : buzzMode == 2 ? SCREAM_MS : WIN_TONE_MS;
  if (t >= len || muted) { noTone(PIN_BUZZ); buzzMode = 0; return; }
  if (buzzMode == 2) tone(PIN_BUZZ, SCREAM_START_HZ + (long)(SCREAM_END_HZ - SCREAM_START_HZ) * (long)t / (long)SCREAM_MS);
}

// ---------------- Helpers ----------------
void goTo(GameState s) { state = s; entered = true; stateStart = millis(); }
void setHead(int a) { angle = constrain(a, HEAD_MIN, HEAD_MAX); head.write(angle); }
unsigned long stepMs() { return motion ? (unsigned long)(HEAD_BASE_MS / SPEED_SCALE + 0.5) : HEAD_BASE_MS; }
bool coinPresent(int a1) { return STOLEN_WHEN_ABOVE ? (a1 < COIN_STOLEN_THR) : (a1 > COIN_STOLEN_THR); }
const char* stateName() {
  switch (state) { case S_RESET: return "RESET"; case S_IDLE: return "IDLE"; case S_GUARDING: return "GUARDING";
                   case S_WIN: return "WIN"; default: return "LOSE"; }
}
void printScore() {
  Serial.print(F("SCORE  WINs: ")); Serial.print(wins);
  Serial.print(F("   LOSEs: ")); Serial.println(losses);
}
void help() {
  Serial.println(F("Commands:  w = print WINs/LOSEs    b = mute/unmute buzzer    s = STOP / resume    ? = help"));
}

// ---------------- Setup ----------------
void setup() {
  Serial.begin(115200);
  pinMode(PIN_IN1, OUTPUT); pinMode(PIN_IN2, OUTPUT); pinMode(PIN_ENA, OUTPUT);
  pinMode(PIN_BUZZ, OUTPUT);
  motorStop();
  head.attach(PIN_SERVO);
  setHead(HEAD_IDLE);
  delay(300);
  Serial.println(F("=== DIRTY THIEF ==="));
  help();
  Serial.println(F("PIR warming up for 10 s (motion ignored until then)."));
  goTo(S_RESET);
}

// ---------------- Loop ----------------
void loop() {
  unsigned long now = millis();

  // ---- commands ----
  while (Serial.available()) {
    char c = Serial.read();
    if (c == 'w' || c == 'W') printScore();
    else if (c == 'b' || c == 'B') {
      muted = !muted;
      if (muted) noTone(PIN_BUZZ);
      Serial.println(muted ? F("Buzzer MUTED") : F("Buzzer ON"));
    }
    else if (c == 's' || c == 'S') {
      stopped = !stopped;
      if (stopped) {
        motorStop(); noTone(PIN_BUZZ); buzzMode = 0; head.detach();
        Serial.println(F("###### STOPPED - motor off, servo limp, buzzer off. Type s to resume. ######"));
      } else {
        head.attach(PIN_SERVO); setHead(HEAD_IDLE);
        Serial.println(F("Resumed."));
        goTo(S_RESET);
      }
    }
    else if (c == '?') help();
  }
  if (stopped) { motorStop(); return; }

  // ---- sensors ----
  int pot = analogRead(PIN_POT);
  int a1  = analogRead(PIN_STOLEN);
  int a2  = analogRead(PIN_INSERT);
  int a3  = analogRead(PIN_PIR);
  bool newMotion = (now >= PIR_WARMUP_MS) && (a3 > PIR_THR);
  if (state == S_GUARDING && newMotion != motion)
    Serial.println(newMotion ? F(">> MOTION DETECTED - head sweeping faster") : F(">> motion stopped - normal sweep"));
  motion = newMotion;

  // ---- state machine ----
  switch (state) {

    case S_RESET: {                                   // arm home OR 1.5 s timeout
      if (entered) { entered = false; Serial.println(F("== RESET: returning arm home ==")); setHead(HEAD_IDLE); }
      bool home = abs(pot - POT_ZERO) <= POT_TOL;
      if (home || now - stateStart >= ARM_TIMEOUT_MS) {
        motorStop();
        if (!home) { Serial.print(F("   (arm homing timed out at pot=")); Serial.print(pot); Serial.println(F(")")); }
        goTo(S_IDLE);
      } else if (pot < POT_ZERO) armUp(PWM_RETURN);
      else armDown(PWM_RETURN);
    } break;

    case S_IDLE: {                                    // wait for a coin through the slot
      if (entered) { entered = false; motorStop(); setHead(HEAD_IDLE); Serial.println(F("== IDLE: insert a coin ==")); }
      if (a2 < COIN_INSERT_THR) {
        Serial.print(F(">> COIN INSERTED (A1=")); Serial.print(a2); Serial.println(F(")"));
        sound(1);
        goTo(S_GUARDING);
      }
    } break;

    case S_GUARDING: {
      if (entered) {
        entered = false; coinSeen = false; pastThrSince = 0;
        sweepDir = (angle >= HEAD_MAX) ? -1 : 1; lastStep = now;
        Serial.println(F("== GUARDING: waiting for the coin to land on the pedestal =="));
      }
      // head sweep, 1 degree per step, faster while motion is detected
      if (now - lastStep >= stepMs()) {
        lastStep = now;
        int a = angle + sweepDir;
        if (a >= HEAD_MAX || a <= HEAD_MIN) sweepDir = -sweepDir;
        setHead(a);
      }
      // arm the stolen check only after the coin is seen on the pedestal
      if (!coinSeen) {
        if (coinPresent(a1)) { coinSeen = true; Serial.println(F(">> Coin on pedestal - the guard is watching!")); }
        break;
      }
      // coin taken? (must stay past the threshold for STOLEN_CONFIRM_MS)
      if (!coinPresent(a1)) {
        if (pastThrSince == 0) { pastThrSince = now; takenAngle = angle; }
        if (now - pastThrSince >= STOLEN_CONFIRM_MS) {
          Serial.print(F(">> COIN TAKEN at head angle ")); Serial.print(takenAngle);
          Serial.print(F(" deg (critical ")); Serial.print(CRITICAL_ANGLE); Serial.println(F(")"));
          goTo(takenAngle > CRITICAL_ANGLE ? S_WIN : S_LOSE);
        }
      } else pastThrSince = 0;
    } break;

    case S_WIN: {                                     // guard looks away for 2 s
      if (entered) {
        entered = false; wins++;
        setHead(HEAD_MAX);
        sound(3);
        Serial.println(F("****** WIN - the thief got away! ******"));
        printScore();
      }
      if (now - stateStart >= WIN_LOOK_AWAY_MS) goTo(S_RESET);
    } break;

    case S_LOSE: {                                    // face the coin, swipe arm down, scream
      if (entered) {
        entered = false; losses++; losePhase = 0; phaseStart = now;
        setHead(HEAD_MIN);
        sound(2);
        Serial.println(F("###### LOSE - CAUGHT! ######"));
        printScore();
      }
      if (losePhase == 0) {                           // swipe down
        if (pot <= POT_STRIKE || pot <= POT_LIMIT_DOWN || now - phaseStart >= ARM_TIMEOUT_MS) {
          motorStop(); losePhase = 1; phaseStart = now;
        } else armDown(PWM_DOWN);
      } else if (now - phaseStart >= LOSE_HOLD_MS) {  // hold, then RESET brings the arm home
        goTo(S_RESET);
      }
    } break;
  }

  // safety: never drive the arm past the straight-down limit
  if (pot < POT_LIMIT_DOWN && digitalRead(PIN_IN2) == HIGH) motorStop();

  updateBuzzer(now);

  // ---- continuous game-state print ----
  if (now - lastStatus >= STATUS_PRINT_MS) {
    lastStatus = now;
    Serial.print(F("[")); Serial.print(stateName()); Serial.print(F("] "));
    if (state == S_IDLE) Serial.print(F("idle - waiting for coin"));
    else if (state == S_GUARDING) {
      if (!coinSeen) Serial.print(F("guarding - coin not on pedestal yet"));
      else if (motion) Serial.print(F("guarding - MOTION DETECTED (faster head sweep)"));
      else Serial.print(F("guarding"));
    }
    else if (state == S_WIN) Serial.print(F("WIN"));
    else if (state == S_LOSE) Serial.print(F("LOSE"));
    else Serial.print(F("resetting"));
    if (now < PIR_WARMUP_MS) Serial.print(F(" (PIR warming up)"));
    Serial.print(F("  | head=")); Serial.print(angle);
    Serial.print(F(" pot=")); Serial.print(pot);
    Serial.print(F(" insert(A1)=")); Serial.print(a2);
    Serial.print(F(" pedestal(A2)=")); Serial.print(a1);
    Serial.print(F(" A3=")); Serial.print(a3);
    if (muted) Serial.print(F(" [muted]"));
    Serial.println();
  }
}
`;
  ex("foc", { title: "FOC brushless motor: ESP32-S3 + DRV8313 + AS5600", lvl: "Motors", desc: "Field-oriented control of a 48 V BLDC (42BSB81-48-01, 4 pole pairs, 4.03 Ω). The AS5600 reads the rotor angle over I2C; the code aligns the sensor, then every loop turns (u_d, u_q) into three 25 kHz PWM duties with inverse Park, inverse Clarke and space-vector PWM. With a 4 Ω winding the current follows from u_q = R i_q + K_e ω, so no current sensors are needed. A 1 ms PI loop sets i_q (limit 1.5 A; the DRV8313 trips at 3 A). The supply cannot absorb energy, so when braking the code adds i_d (no torque) and the winding turns the energy into heat: VM stays at 48 V. Built exactly like this it runs on the bench: see the FOC lessons. Speed: drag the Wiper position of RV1 while it runs: 50 % = stop, 100 % = +3000 rpm, 0 % = −3000 rpm (it starts at 75 %, about +1700 rpm). It aligns the sensor for 0.3 s first. Run asks how to simulate the 25 kHz PWM: real time averages each PWM period in the driver (speed, currents and VM are right; no switching ripple), exact edges show the ripple but run far slower than real time (the clock shows how far it is). Change it later in the circuit settings.",
    parts: [Object.assign(pt("U1", "ESP32S3", { IO4: "IN1", IO5: "IN2", IO6: "IN3", IO7: "EN", IO11: "NRST", IO12: "NFLT", IO1: "VSNS", IO2: "POT", IO8: "SDA", IO9: "SCL", "3V3": "V33", GND: "GND" }, { lang: "ino", code: FOC_ESP, pwmAvg: false }, [0, 0]), { xy: [420, 250] }),
      Object.assign(pt("U2", "DRV8313", { EN1: "EN", EN2: "EN", EN3: "EN", IN1: "IN1", IN2: "IN2", IN3: "IN3", nRESET: "NRST", nSLEEP: "V33", nFAULT: "NFLT", OUT1: "PU", OUT2: "PV", OUT3: "PW", VM: "VM", GND: "GND" }, {}, [2, 0]), { xy: [420, 20] }),
      Object.assign(pt("M1", "BLDC", { U: "PU", V: "PV", W: "PW" }, { model: "42BSB81-48-01 (48 V, 60 W, 4 pole pairs)", Jl: "1e-5", load: "0" }, [4, 0]), { xy: [720, 20] }),
      Object.assign(pt("U3", "AS5600", { VDD5V: "V33", VDD3V3: "V33", GND: "GND", SDA: "SDA", SCL: "SCL", DIR: "GND" }, { shaft: "M1", gap: "1.5" }, [4, 2]), { xy: [150, 410] }),
      Object.assign(pt("RV1", "POT", { 1: "GND", W: "POT", 3: "V33" }, { R: "10k", pos: "75" }, [3, 1]), { xy: [200, 190] }),
      Object.assign(pt("R1", "R", { 1: "V33", 2: "SDA" }, { R: "2.2k" }, [3, 2]), { xy: [200, 284] }), Object.assign(pt("R2", "R", { 1: "V33", 2: "SCL" }, { R: "2.2k" }, [3, 3]), { xy: [200, 344] }),
      Object.assign(pt("R3", "R", { 1: "V33", 2: "NFLT" }, { R: "10k" }, [3, 4]), { xy: [620, -60] }),
      Object.assign(pt("R4", "R", { 1: "VM", 2: "VSNS" }, { R: "100k" }, [1, 4]), { xy: [200, -80] }), Object.assign(pt("R5", "R", { 1: "GND", 2: "VSNS" }, { R: "5.1k" }, [1, 5]), { xy: [200, -10] }),
      Object.assign(pt("C1", "C", { 1: "VM", 2: "GND" }, { C: "470u", V: "63" }, [2, 4]), { xy: [640, 190] }),
      Object.assign(pt("B1", "PSU", { "+": "VM", "-": "GND" }, { V: "48", I: "3", sink: "no" }, [2, 5]), { xy: [640, 280] }), Object.assign(pt("G1", "GND", { G: "GND" }, {}, [3, 5]), { xy: [780, 330] })],
    probes: ["VM", "PU"] });
  ex("dirtythief", { title: "Dirty Thief coin game (UNO R4 WiFi, Arduino)", lvl: "Projects", video: { url: "https://drive.google.com/drive/folders/1cKvNeSg6ZImXC56Dsyl_K7aIUk0FvsTJ", label: "Watch the system tour video of the real machine" }, settings: { reuse: true }, desc: "Press Run: after 1 s a coin drops in the slot and the guard's head (the SG90 servo, SV1) sweeps between 180° and 20° over a gold coin. Lift the prize coin (hold the pedestal PD1) while the head is turned away past 100°: WIN. Caught (head ≤ 100°): the N20 arm swings down to pot 730 and the buzzer screams 600→3200 Hz, then the arm homes to 900. After each round the head waits at 180°: tap the coin slot G1 to drop the next coin. Wave at the PIR (tick 'Someone moving') to make the head sweep 1.5× faster. The PIR is ignored for the first 10 s. Serial: w, b, s, ?.",
    parts: [Object.assign(pt("U1", "UNOR4", { VIN: "V8", "5V": "V5", GND: "GND", A0: "POT", A1: "GATE", A2: "PED", A3: "PIR", D6: "BZB", D7: "IN1", D8: "IN2", D9: "ENA", D10: "SRV" }, { lang: "ino", code: DIRTY_THIEF, pwmAvg: false }, [0, 0]), { xy: [330, 60] }),
      Object.assign(pt("B1", "PSU", { "+": "V8", "-": "GND" }, { V: "8", I: "1.5" }, [0, 0]), { xy: [80, 220] }),
      Object.assign(pt("G1", "COINGATE", { A: "LEDA", K: "GND", L1: "V5", L2: "GATE" }, { auto: "1" }, [0, 0]), { xy: [800, 60] }), Object.assign(pt("R3", "R", { 1: "V5", 2: "LEDA" }, { R: "220" }, [0, 0]), { xy: [640, 0] }), Object.assign(pt("R4", "R", { 1: "GATE", 2: "GND" }, { R: "10k" }, [0, 0]), { xy: [990, 110] }),
      Object.assign(pt("PD1", "COINPED", { 1: "V5", 2: "PED" }, {}, [0, 0]), { xy: [800, 210] }), Object.assign(pt("R2", "R", { 1: "PED", 2: "GND" }, { R: "10k" }, [0, 0]), { xy: [990, 218] }),
      Object.assign(pt("S1", "PIR", { VCC: "V5", OUT: "PIR", GND: "GND" }, {}, [0, 0]), { xy: [800, 340] }),
      Object.assign(pt("SV1", "SERVO", { GND: "GND", "V+": "V5", SIG: "SRV" }, { model: "SG90" }, [0, 0]), { xy: [70, 70] }),
      Object.assign(pt("U2", "L298N", { IN1: "IN1", IN2: "IN2", ENA: "ENA", IN3: "GND", IN4: "GND", ENB: "GND", OUT1: "M1", OUT2: "M2", VS: "V8", GND: "GND" }, {}, [0, 0]), { xy: [620, 450] }),
      Object.assign(pt("M1", "ARMMOTOR", { "+": "M1", "-": "M2", P1: "V5", W: "POT", P3: "GND" }, {}, [0, 0]), { xy: [900, 450] }), Object.assign(pt("C1", "C", { 1: "M1", 2: "M2" }, { C: "100n" }, [0, 0]), { xy: [910, 600] }),
      Object.assign(pt("R5", "R", { 1: "BZB", 2: "QB" }, { R: "1k" }, [0, 0]), { xy: [80, 450] }), Object.assign(pt("Q1", "2N3904", { C: "BZC", B: "QB", E: "GND" }, {}, [0, 0]), { xy: [240, 436] }), Object.assign(pt("BZ1", "MAGBUZZ", { "+": "V5", "-": "BZC" }, {}, [0, 0]), { xy: [420, 420] }), Object.assign(pt("D1", "1N4148", { A: "BZC", K: "V5" }, {}, [0, 0]), { xy: [420, 520] }),
      Object.assign(pt("GND1", "GND", { G: "GND" }, {}, [0, 0]), { xy: [100, 330] })] });

  /* ------------------------------------------------------------ guided labs */
  // h: { sim, out(ref), part(ref), v(net), freq(net), warns(), bus(kind), t }
  const lab = (o) => X.labs.push(o);
  lab({ id: "lab-led", title: "1 · LED current and the resistor", ex: "blink", T: 1.5,
    goal: "Choose the resistor so the LED current is about 10 mA, and see the LED blink at 1 Hz.",
    steps: ["Press Run and watch D1 blink; probe LED_A in the Scope tab.", "Select R1 and read the LED current in D1's readout.", "Try R1 = 100 Ω and 2.2 kΩ: what happens to the current and to the brightness?", "Set R1 so that I ≈ 10 mA: R = (5 V − V_F) / 10 mA."],
    checks: [{ text: "the LED current (while on) is between 7 and 13 mA", fn: (h) => { const i = h.peak("D1"); return i > 7e-3 && i < 13e-3; } },
      { text: "the program blinks (printed on and off)", fn: (h) => /on[\s\S]*off[\s\S]*on/.test(h.out("U1")) }] });
  lab({ id: "lab-button", title: "2 · Inputs, pull-ups and bounce", ex: "button", T: 2, demo: [[0.6, "press", "S1", true], [0.9, "press", "S1", false], [1.3, "press", "S1", true], [1.6, "press", "S1", false]],
    goal: "Read a button without a floating input and count each press exactly once.",
    steps: ["Run. Tap and hold S1 on the schematic, then release: the LED toggles and the count goes up.", "Remove Pin.PULL_UP from the code and run again: the warning says the input floats.", "Set S1's bounce to 10 ms and the debounce sleep to 1 ms: one press now counts several times. Restore 30 ms."],
    checks: [{ text: "at least one press was counted", fn: (h) => /pressed 1/.test(h.out("U1")) }, { text: "no floating-input warning", fn: (h) => !h.warns().some((w) => /floating/.test(w.text)) }] });
  lab({ id: "lab-imu", title: "3 · I2C and an IMU", ex: "imu", T: 1.5,
    goal: "Get pitch and roll from the accelerometer and understand the I2C transaction in the bus log.",
    steps: ["Run and open the Bus tab: find the write of 0x6B = 0 and the 6-byte read from 0x3B.", "Set U2's pitch to 35° while running: the printed pitch follows within a degree or two (the chip's zero offset).", "Delete R1 (a pull-up): what does the bus log say?", "Put R1 back as 47 kΩ and set Wire.setClock(400000) in setup(): read the rise-time warning."],
    checks: [{ text: "the sensor was found (ACK at 0x68)", fn: (h) => h.bus("I2C").some((e) => e.addr === 0x68 && e.ack) }, { text: "printed pitch within 3° of U2's pitch", fn: (h) => { const m = [...h.out("U1").matchAll(/pitch (-?[0-9.]+)/g)].pop(); return m && Math.abs(+m[1] - h.prop("U2", "pitch")) < 3; } }] });
  lab({ id: "lab-555", title: "4 · Timing with a 555", ex: "ne555", T: 0.02,
    goal: "Predict and measure the frequency f = 1.44 / ((R1 + 2 R2) C).",
    steps: ["Run, then pause: in the Scope, CT ramps between 1/3 and 2/3 of 5 V while OUT is a square wave.", "Read the measured frequency on OUT in the Scope's table.", "Change R2 to 3.3 kΩ and predict the new frequency before running."],
    checks: [{ text: "OUT oscillates at 1/((R1+2R2)·C·ln2) ± 10 %", fn: (h) => { const R1 = h.num("R1", "R"), R2 = h.num("R2", "R"), C = h.num("C1", "C"), f0 = 1 / (0.6931 * (R1 + 2 * R2) * C), f = h.freq("OUT"); return f > 0.9 * f0 && f < 1.1 * f0; } }] });
  lab({ id: "lab-shift", title: "5 · 3.3 V and 5 V logic", ex: "shifter", T: 0.4,
    goal: "Talk from a 5 V board to a 3.3 V chip without damaging it.",
    steps: ["Run: WHO_AM_I = 0x68 is printed.", "Now wire around the shifter: delete U3 and set U2's SDA/SCL nets to SDA5/SCL5 (select the pins). Run: the warning explains the damage through the ESD diodes.", "Undo (load the example again)."],
    checks: [{ text: "WHO_AM_I read as 0x68", fn: (h) => /WHO_AM_I = 0x68/.test(h.out("U1")) }, { text: "no part damaged", fn: (h) => !h.warns().some((w) => /damaged/.test(w.text)) }] });
  lab({ id: "lab-pid", title: "6 · Tuning a speed PID", ex: "pid", T: 2.5,
    goal: "Make the motor reach 150 rpm, then 250 rpm, with little overshoot.",
    steps: ["Run and open the Serial tab: the printed rpm settles near the set-point.", "Set ki = 0: there is a steady-state error (P alone needs an error to make a voltage).", "Set kp = 8: the loop gets noisy and oscillates (the encoder quantises speed in 16.7 rpm steps at 100 Hz).", "Find kp, ki that settle within 0.3 s."],
    checks: [{ text: "rpm within 10 % of 250 at the end", fn: (h) => { const m = [...h.out("U1").matchAll(/sp=250 rpm=(-?[0-9.]+)/g)].pop(); return m && Math.abs(+m[1] - 250) < 25; } }] });
  lab({ id: "lab-can", title: "7 · CAN bus and termination", ex: "can", T: 0.8,
    goal: "See a CAN frame acknowledged and learn why the bus needs termination.",
    steps: ["Run: node A prints the replies of node B.", "Pause, turn off the 120 Ω jumper on both modules (MA, MB → J1), and run on: the frames are no longer acknowledged.", "Set MB's crystal to 16 MHz: the bit rates no longer match."],
    checks: [{ text: "node A received a reply", fn: (h) => /reply 0x124/.test(h.out("U1")) }] });
  lab({ id: "lab-temp", title: "8 · 1-Wire temperature", ex: "ds18b20", T: 2.5,
    goal: "Read the DS18B20 correctly, including the 85 °C power-up value.",
    steps: ["Run: the first reading arrives after the 750 ms conversion.", "Change U2's temperature while it runs.", "Remove R1: the bus has no pull-up and scan() finds nothing."],
    checks: [{ text: "printed temperature within 0.1 °C of U2", fn: (h) => { const m = [...h.out("U1").matchAll(/temperature (-?[0-9.]+)/g)].pop(); return m && Math.abs(+m[1] - h.prop("U2", "T")) < 0.1; } }] });

  /* ------------------------------------------------------------ starter programs (each tested on its board) */
  const TPL = {"py": "# MicroPython: blink and print\nfrom machine import Pin\nimport time\nled = Pin(PIN, Pin.OUT)\nn = 0\nwhile True:\n    led.toggle()\n    n += 1\n    print(\"blink\", n)\n    time.sleep_ms(250)\n", "ino": "// Arduino: blink and print\nconst int LED = PIN;\nvoid setup() {\n  pinMode(LED, OUTPUT);\n  Serial.begin(115200);\n}\nvoid loop() {\n  static int n = 0;\n  digitalWrite(LED, !digitalRead(LED));\n  Serial.print(\"blink \"); Serial.println(++n);\n  delay(250);\n}\n", "c_PICO2": "// Pico SDK (C): blink and print\n#include \"pico/stdlib.h\"\n#define LED PIN\nint main() {\n  stdio_init_all();\n  gpio_init(LED); gpio_set_dir(LED, GPIO_OUT);\n  int n = 0;\n  while (true) {\n    gpio_put(LED, !gpio_get(LED));\n    printf(\"blink %d\\n\", ++n);\n    sleep_ms(250);\n  }\n}\n", "c_ESP32S3": "// ESP-IDF (C): blink and print\n#include <stdio.h>\n#include \"freertos/FreeRTOS.h\"\n#include \"freertos/task.h\"\n#include \"driver/gpio.h\"\n#define LED PIN\nvoid app_main(void) {\n  gpio_reset_pin(LED);\n  gpio_set_direction(LED, GPIO_MODE_OUTPUT);\n  int n = 0, on = 0;\n  while (1) {\n    on = !on; gpio_set_level(LED, on);\n    printf(\"blink %d\\n\", ++n);\n    vTaskDelay(pdMS_TO_TICKS(250));\n  }\n}\n", "c_G431": "// STM32 HAL (C): blink LD2 (PA5) and print on USART2 (the Nucleo's USB virtual COM port)\n#include \"main.h\"\n#include <stdio.h>\nUART_HandleTypeDef huart2;\nint __io_putchar(int ch) { HAL_UART_Transmit(&huart2, (uint8_t*)&ch, 1, 10); return ch; }   // printf → USART2\nint main(void) {\n  HAL_Init();\n  __HAL_RCC_GPIOA_CLK_ENABLE();\n  __HAL_RCC_USART2_CLK_ENABLE();\n  huart2.Instance = USART2; huart2.Init.BaudRate = 115200; huart2.Init.WordLength = UART_WORDLENGTH_8B;\n  huart2.Init.StopBits = UART_STOPBITS_1; huart2.Init.Parity = UART_PARITY_NONE; huart2.Init.Mode = UART_MODE_TX_RX;\n  HAL_UART_Init(&huart2);\n  GPIO_InitTypeDef g = {0};\n  g.Pin = GPIO_PIN_5; g.Mode = GPIO_MODE_OUTPUT_PP; g.Pull = GPIO_NOPULL; g.Speed = GPIO_SPEED_FREQ_LOW;\n  HAL_GPIO_Init(GPIOA, &g);\n  int n = 0;\n  while (1) {\n    HAL_GPIO_TogglePin(GPIOA, GPIO_PIN_5);\n    printf(\"blink %d\\r\\n\", ++n);\n    HAL_Delay(250);\n  }\n}\n", "c_UNO": "// AVR C (registers): blink PB5 = D13 and print over the UART\n#include <avr/io.h>\n#include <util/delay.h>\n#include <stdio.h>\nvoid uart_put(char c) { while (!(UCSR0A & (1 << UDRE0))); UDR0 = c; }\nvoid uart_print(const char* s) { while (*s) uart_put(*s++); }\nint main(void) {\n  UBRR0 = 8; UCSR0A = 0; UCSR0B = (1 << TXEN0); UCSR0C = 3 << UCSZ00;   // 115200 baud at 16 MHz\n  DDRB |= (1 << DDB5);\n  char buf[24]; int n = 0;\n  while (1) {\n    PORTB ^= (1 << PORTB5);\n    sprintf(buf, \"blink %d\\r\\n\", ++n); uart_print(buf);\n    _delay_ms(250);\n  }\n}\n"};
  X.LED_PIN = { PICO2: ["GP15", "15"], ESP32S3: ["IO5", "5"], G431: ["PA5", '"PA5"'], UNO: ["D13", "13"], UNOR4: ["D13", "13"] };
  X.template = (board, lang) => { const pin = X.LED_PIN[board] || ["", "0"]; let t = lang === "c" ? TPL["c_" + board] : TPL[lang]; if (!t) return "";
    const v = board === "G431" && lang === "ino" ? "PA5" : pin[1]; return t.replace(/\bPIN\b/g, v); };

  /* ------------------------------------------------------------ helpers */
  // run a lab's scripted inputs ("Show me" in the lab, and the tests): [time, "press", ref, on] or [time, "set", ref, prop, value]
  X.demo = (sim, demo) => { const q = (demo || []).slice().sort((a, b) => a[0] - b[0]);
    sim.listeners.push(() => { while (q.length && sim.t >= q[0][0] - 1e-12) { const [, what, ref, a, b] = q.shift(), r = sim.parts[ref]; if (!r) continue;
      if (what === "press" && r.press) r.press(!!a); else if (what === "set") { const pp = sim.project.parts.find((x) => x.ref === ref); if (pp) { pp.props[a] = b; if (r.env) r.env(); sim.dirty = true; } } } }); };
  // the engine's project from an example (deep copy)
  X.project = (key) => { const e = X.examples[key]; if (!e) return null; return { format: "fluidsim2d-circuit", version: 1, name: e.title, parts: JSON.parse(JSON.stringify(e.parts)), probes: (e.probes || []).slice(), example: key, ...(e.settings ? { settings: Object.assign({}, e.settings) } : {}) }; };
  // the check helper given a running simulation
  X.helper = (sim) => { const P = FS.CircParts;
    const h = { sim, t: sim.t, out: (ref) => { const r = sim.parts[ref]; return r && r.mcu ? r.mcu.lines.join("\n") + r.mcu.out : ""; }, part: (ref) => sim.parts[ref],
      prop: (ref, k) => { const pp = (sim.project.parts.find((q) => q.ref === ref) || {}).props || {}; return parseFloat(pp[k]); }, num: (ref, k) => { const pp = (sim.project.parts.find((q) => q.ref === ref) || {}).props || {}; return P.parseSI(pp[k]); },
      peak: (ref) => (sim.peaks && sim.peaks[ref]) || 0,
      v: (net) => sim.netV(net), warns: () => [...sim.warnings.values()], bus: (kind) => sim.busLog.filter((e) => e.bus === kind),
      freq: (net) => { const tr = sim.trace && sim.trace[net]; if (!tr || tr.t.length < 4) return 0; const th = (Math.max(...tr.v) + Math.min(...tr.v)) / 2; const up = []; for (let i = 1; i < tr.t.length; i++) if (tr.v[i - 1] < th && tr.v[i] >= th) up.push(tr.t[i]); return up.length > 2 ? (up.length - 1) / (up[up.length - 1] - up[0]) : 0; } };
    return h; };
  // record a net's voltage at every accepted step (for freq checks and the scope)
  // and the peak current of every part that reports one (LEDs), for checks that need "while it was on"
  X.trace = (sim, nets, max = 20000) => { sim.trace = sim.trace || {}; for (const n of nets) sim.trace[n] = sim.trace[n] || { t: [], v: [] };
    if (!sim.__traceHook) { sim.__traceHook = true; sim.listeners.push(() => { for (const [n, tr] of Object.entries(sim.trace)) { tr.t.push(sim.t); tr.v.push(sim.netV(n)); if (tr.t.length > max * 1.25) { tr.t.splice(0, tr.t.length - max); tr.v.splice(0, tr.v.length - max); } }   // trim in chunks: a splice every step is O(max)
      sim.peaks = sim.peaks || {}; for (const [ref, r] of Object.entries(sim.parts)) if (r.current) { const i = Math.abs(r.current()); if (!(sim.peaks[ref] >= i)) sim.peaks[ref] = i; } }); } };
})(FS);
if (typeof module !== "undefined") module.exports = FS;
