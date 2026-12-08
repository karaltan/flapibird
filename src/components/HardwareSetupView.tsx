import React, { useState } from 'react';
import { Check, Copy, Usb } from 'lucide-react';
import { SerialStatus } from '../hooks/useUltrasonicSensor';

interface HardwareSetupViewProps {
  serialStatus: SerialStatus;
  serialError: string | null;
  serialBaudRate: number;
  lastSerialLine: string;
  onBaudRateChange: (baud: number) => void;
  onConnectSerial: () => void;
  onDisconnectSerial: () => void;
  onReturnToPlay: () => void;
}

const ARDUINO_SKETCH = `// SonarFlap — HC-SR04 Ultrasonic Sensor Bridge
// Wire: VCC -> 5V, GND -> GND, TRIG -> Pin 9, ECHO -> Pin 10

const int TRIG_PIN = 9;
const int ECHO_PIN = 10;

void setup() {
  Serial.begin(9600);
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
}

void loop() {
  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);

  // Measure round-trip echo pulse in microseconds (timeout 12ms ~ 200cm)
  long durationUs = pulseIn(ECHO_PIN, HIGH, 12000);
  if (durationUs > 0) {
    float distanceCm = (durationUs * 0.0343f) * 0.5f;
    if (distanceCm >= 2.0f && distanceCm <= 60.0f) {
      Serial.println(distanceCm, 1);
    }
  }
  delay(25); // ~40 Hz update rate
}`;

const WIRING_ROWS = [
  { sensorPin: 'VCC', boardPin: '5V (or 3.3V on HC-SR04P)', purpose: 'Transducer power supply' },
  { sensorPin: 'TRIG', boardPin: 'Digital Pin 9', purpose: '10 µs ultrasonic burst trigger' },
  { sensorPin: 'ECHO', boardPin: 'Digital Pin 10', purpose: 'Round-trip acoustic pulse return' },
  { sensorPin: 'GND', boardPin: 'GND', purpose: 'Common electrical ground' },
];

export const HardwareSetupView: React.FC<HardwareSetupViewProps> = ({
  serialStatus,
  serialError,
  serialBaudRate,
  lastSerialLine,
  onBaudRateChange,
  onConnectSerial,
  onDisconnectSerial,
  onReturnToPlay,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(ARDUINO_SKETCH);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Header & Connection Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Connect a Physical HC-SR04 Ultrasonic Sensor
          </h1>
          <p className="text-sm text-slate-600 mt-1.5 max-w-2xl leading-relaxed">
            Plug an Arduino Uno, Nano, ESP32, or Raspberry Pi Pico into your computer over USB,
            upload the sketch below, and stream real-time hand distance readings straight into the
            game via Web Serial.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {[9600, 115200].map((baud) => (
              <button
                key={baud}
                type="button"
                onClick={() => onBaudRateChange(baud)}
                className={`px-3 py-1.5 font-mono text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  serialBaudRate === baud
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {baud} baud
              </button>
            ))}
          </div>

          {serialStatus === 'CONNECTED' ? (
            <button
              type="button"
              onClick={onDisconnectSerial}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-rose-700 border border-rose-200 bg-rose-50 hover:bg-rose-100 rounded-lg transition-colors whitespace-nowrap"
            >
              Disconnect Sensor
            </button>
          ) : (
            <button
              type="button"
              onClick={onConnectSerial}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Usb className="w-4 h-4" />
              Connect USB Sensor
            </button>
          )}
        </div>
      </div>

      {/* Live Serial Diagnostics Line (Only when error or connected) */}
      {(serialError || serialStatus === 'CONNECTED') && (
        <div className="bg-white border border-slate-200 rounded-xl px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="text-sm">
            <span className="font-medium text-slate-900">
              {serialStatus === 'CONNECTED' ? 'USB Serial Connected' : 'Serial Status'}
            </span>
            <span aria-hidden="true" className="mx-2 text-slate-300">
              ·
            </span>
            {serialError ? (
              <span className="text-rose-600">{serialError}</span>
            ) : (
              <span className="text-slate-600">
                Latest reading:{' '}
                <strong className="font-mono text-teal-700 tabular-nums">
                  {lastSerialLine || 'Waiting for newline-delimited cm value...'}
                </strong>
              </span>
            )}
          </div>
          {serialStatus === 'CONNECTED' && (
            <button
              type="button"
              onClick={onReturnToPlay}
              className="px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
            >
              Fly Now
            </button>
          )}
        </div>
      )}

      {/* Two-Column Wiring + Code Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Wiring Table & Physics Note */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              01. Pin Wiring Guide
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Mount the HC-SR04 facing straight up on your desk so raising your palm increases
              distance cleanly.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2 pr-3">HC-SR04</th>
                  <th className="py-2 pr-3">Arduino</th>
                  <th className="py-2">Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {WIRING_ROWS.map((row) => (
                  <tr key={row.sensorPin}>
                    <td className="py-2.5 pr-3 font-mono font-semibold text-teal-700">
                      {row.sensorPin}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-xs text-slate-900">
                      {row.boardPin}
                    </td>
                    <td className="py-2.5 text-xs text-slate-600">{row.purpose}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="pt-4 border-t border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900">Time-of-Flight Formula</h3>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              Sound travels at 343 m/s (0.0343 cm/µs) at room temperature. Dividing the round-trip
              echo duration by two gives exact hand distance:
            </p>
            <div className="mt-2.5 font-mono text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
              distance_cm = (echo_microseconds × 0.0343) / 2
            </div>
          </div>
        </div>

        {/* Arduino Sketch Panel */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900">
                02. Arduino Sketch
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Outputs one centimeter value per line at ~40 Hz
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 border border-slate-200 hover:border-slate-300 rounded-lg transition-colors whitespace-nowrap"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-teal-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy Sketch'}
            </button>
          </div>
          <pre className="p-6 text-xs font-mono leading-relaxed text-slate-800 bg-slate-50 overflow-x-auto">
            <code>{ARDUINO_SKETCH}</code>
          </pre>
        </div>
      </div>
    </div>
  );
};
