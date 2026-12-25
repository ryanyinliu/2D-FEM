/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* circgen.js - Circuit Lab generic components: a blank form for every kind of part (all but the microcontroller boards).
   A generic part runs the same model as the named part it is based on; every constant of that model is a field the user
   fills in. Parts that differ only in their values share one form (`also`). The fields come from the model itself
   (P.genProps in circparts.js), so a form never lists a value the simulation does not use. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const P = FS.CircParts, LIB = P.LIB;
  /* base id: name, or [name, ids that share the form, what "like" is called] */
  const G = {
    /* passive, sources, input */
    R: "Generic resistor", POT: "Generic potentiometer", C: "Generic capacitor", CE: "Generic electrolytic capacitor", L: "Generic inductor", FUSE: "Generic fuse", XFMR: "Generic transformer",
    BAT: "Generic battery", PSU: "Generic bench supply", USB5: "Generic fixed-voltage supply", LIPO: "Generic Li-ion cell", VSIG: "Generic signal generator",
    SW: "Generic toggle switch", BTN: "Generic push button", SPDT: "Generic changeover switch (SPDT)", JOY: "Generic joystick module", KY040: "Generic rotary encoder knob", LIMIT: "Generic limit switch",
    /* semiconductors */
    "1N4007": ["Generic diode", ["1N4148"], "a silicon diode"], "1N5819": ["Generic Schottky diode", ["1N5822"], "a Schottky diode"], "1N4733A": ["Generic zener diode", ["1N4728A"], "a zener diode"],
    "2N3904": ["Generic NPN transistor", ["2N2222A", "BC547B", "TIP31C"], "an NPN transistor"], "2N3906": ["Generic PNP transistor", ["BC557B", "TIP32C"], "a PNP transistor"], TIP120: "Generic Darlington NPN transistor",
    IRLZ44N: ["Generic N-channel MOSFET", ["2N7000", "BSS138", "AO3400A", "IRF540N"], "an N-channel MOSFET"], AO3401A: ["Generic P-channel MOSFET", ["IRF9540N"], "a P-channel MOSFET"], DB107: "Generic bridge rectifier", BPW34: "Generic photodiode",
    /* outputs and actuators */
    LED: "Generic LED", BUZZ: "Generic piezo buzzer", RGBLED: "Generic RGB LED (common cathode)", SEG7: "Generic 7-segment display (common cathode)", ABUZZ: "Generic active buzzer", MAGBUZZ: "Generic magnetic buzzer",
    LCD_I2C: "Generic character LCD (HD44780 + PCF8574)", NEOSTRIP: "Generic addressable RGB strip (WS2812 protocol)",
    MOTOR: "Generic DC motor", SERVO: "Generic hobby servo", STEPPER: "Generic stepper motor (bipolar)", BLDC: "Generic brushless motor with Hall sensors", RELAY: "Generic relay", SOLENOID: "Generic solenoid", FAN: "Generic fan with tachometer", VIBMOT: "Generic vibration motor", RELAYMOD: "Generic relay module", ARMMOTOR: "Generic gear motor arm with feedback pot",
    /* logic */
    "74HC00": "Generic quad 2-input NAND", "74HC08": "Generic quad 2-input AND", "74HC32": "Generic quad 2-input OR", "74HC86": "Generic quad 2-input XOR", "74HC04": "Generic hex inverter", "74HC02": "Generic quad 2-input NOR", "74HC14": "Generic hex Schmitt-trigger inverter", "74AHCT125": "Generic quad 3-state buffer",
    "74HC74": "Generic dual D flip-flop", "74HC595": "Generic 8-bit shift register with latch (595)", "74HC165": "Generic 8-bit parallel-in shift register (165)", CD74HC4067: "Generic 16-channel analog mux", SN74LVC245: "Generic octal bus transceiver (245)", TXS0108E: "Generic 8-bit bidirectional level shifter", CD4017: "Generic decade counter (4017)",
    /* analog */
    NE555: "Generic 555 timer", LM358: ["Generic dual op-amp", ["MCP6002", "TL072"], "a dual op-amp"], LM324: "Generic quad op-amp", LM393: "Generic dual comparator (open collector)", INA826: "Generic instrumentation amplifier", PC817: "Generic optocoupler (transistor output)", "6N137": "Generic optocoupler (logic output)",
    /* drivers */
    L298N: "Generic dual H-bridge (bipolar, 298 pinout)", L293D: "Generic quad half-bridge (bipolar, 293 pinout)", TB6612FNG: "Generic dual H-bridge (IN1/IN2/PWM)", DRV8833: "Generic dual H-bridge (IN1/IN2)", DRV8871: "Generic DC motor driver (IN1/IN2, R_ILIM)", DRV8876: ["Generic DC motor driver (PH/EN, IPROPI)", ["DRV8874"], "a DRV887x driver"], VNH5019: "Generic high-current motor driver",
    A4988: "Generic stepper driver (STEP/DIR, 1/16)", DRV8825: "Generic stepper driver (STEP/DIR, 1/32)", TMC2209: "Generic stepper driver (STEP/DIR + UART)", TMC5160: "Generic stepper driver + motion controller (5160 registers)", DRV8313: "Generic 3-phase motor driver", ULN2003A: "Generic 7-channel Darlington array", ULN2803A: "Generic 8-channel Darlington array", TPIC6B595: "Generic power shift register (open drain)",
    TC4427: "Generic dual gate driver", TC4428: "Generic dual gate driver, one inverting", UCC27524: "Generic dual gate driver with enables", IR2104: "Generic half-bridge gate driver", DRV8701: "Generic H-bridge gate driver", DRV8323: "Generic 3-phase gate driver (8323 registers)",
    /* power */
    LM7805: ["Generic linear regulator (3 pins)", ["AMS1117-3.3"], "a fixed linear regulator"], "AP2112K-3.3": "Generic LDO with enable", LM317: "Generic adjustable linear regulator", LM2596: "Generic buck converter module", TPS54331: "Generic buck converter (R1/R2)", TPS63020: "Generic buck-boost converter (R1/R2)", TP4056: "Generic Li-ion charger", LM74700: "Generic ideal diode controller", BQ76920: "Generic battery monitor (76920 registers)",
    /* sensors */
    "ACS712-05B": ["Generic Hall current sensor", ["ACS723-05AB"], "a Hall current sensor"], ENC: "Generic quadrature encoder", SLOTENC: "Generic optical slot sensor", A3144: "Generic Hall switch", SS49E: "Generic linear Hall sensor", PIR: "Generic PIR motion sensor", HCSR04: "Generic ultrasonic distance sensor", ADXL335: "Generic analog 3-axis accelerometer", LOADCELL: "Generic load cell", LDR: "Generic light-dependent resistor", NTC: "Generic NTC thermistor",
    FSR402: "Generic force-sensing resistor", FLEX: "Generic flex sensor", MQ2: "Generic gas sensor module", FLAME: "Generic flame sensor module", RAIN: "Generic rain sensor module", TCRT5000: "Generic IR reflection sensor module", SOIL: "Generic soil moisture sensor", LM35: "Generic analog temperature sensor", MAX4466: "Generic microphone amplifier", VS1838B: "Generic IR receiver + remote", MAX6675: "Generic thermocouple module (6675 protocol)", REED: "Generic reed switch", TILT: "Generic tilt switch", FLOAT: "Generic float switch", COINGATE: "Generic coin light gate", COINPED: "Generic coin pedestal",
    DS18B20: "Generic 1-Wire temperature sensor (18B20 protocol)" };
  /* bus parts with their own register map: "Generic <what it is> (<part> registers)" */
  const REG = { MPU6050: "6-axis IMU", ICM42688: "6-axis IMU", BMI270: "6-axis IMU", LSM6DSOX: "6-axis IMU", ADXL345: "3-axis accelerometer", BNO085: "9-axis IMU with fusion", LIS3MDL: "3-axis magnetometer", AS5600: "magnetic angle sensor", AS5048A: "magnetic angle sensor", MT6701: "magnetic angle sensor", VL53L1X: "time-of-flight sensor", VL53L5CX: "multizone time-of-flight sensor", MS5837: "water pressure sensor", BMP390: "barometric sensor", BME280: "humidity and pressure sensor", TMP117: "digital temperature sensor",
    PCA9685: "16-channel PWM driver", MCP23017: "16-bit I/O expander", TCA9548A: "I2C multiplexer", ADS1115: "16-bit ADC", MCP3008: "10-bit ADC", ADS1256: "24-bit ADC", MCP4725: "12-bit DAC", INA219: "current monitor", INA226: "current monitor", INA228: "current monitor", HX711: "load-cell ADC", NAU7802: "load-cell ADC", LS7366R: "quadrature counter", DS3231: "real-time clock", W25Q128: "SPI flash",
    SN65HVD230: "CAN transceiver", MCP2515: "CAN controller", MCP2515MOD: "CAN module", MAX3485: "RS-485 transceiver", MAX3232: "RS-232 transceiver", CP2102N: "USB-UART bridge", W5500: "Ethernet controller", ISO1540: "isolated I2C buffer" };
  const NOREG = new Set(["SN65HVD230", "MAX3485", "MAX3232", "CP2102N", "ISO1540"]);
  for (const id of P.ORDER.slice()) { const d = LIB[id]; if (d.cat === "Microcontrollers" || id === "GND" || d.gen) continue;
    if (G[id]) { const [name, also, like] = [].concat(G[id]).length > 1 ? G[id] : [[].concat(G[id])[0]]; P.generic(id, name, { also, like }); }
    else if (REG[id]) P.generic(id, `Generic ${REG[id]}${NOREG.has(id) ? "" : ` (${d.name.split(" ")[0]} registers)`}`); }
})(FS);
if (typeof module !== "undefined") module.exports = FS;
