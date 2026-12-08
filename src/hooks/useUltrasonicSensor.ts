import { useCallback, useEffect, useRef, useState } from 'react';
import { SensorSettings, SensorSource } from '../types/game';

export type WebcamStatus = 'IDLE' | 'REQUESTING' | 'ACTIVE' | 'ERROR';
export type WebcamTrackingMode = 'HEIGHT' | 'PROXIMITY';
export type SerialStatus = 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED' | 'UNSUPPORTED' | 'ERROR';

export interface SensorDisplayMetrics {
  distanceCm: number;
  echoUs: number;
  normalizedAltitude: number;
}

export interface WebcamCentroid {
  x: number; // 0..1
  y: number; // 0..1
  coverage: number; // 0..1
  active: boolean;
}

interface SerialPortLike {
  open: (options: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
}

interface NavigatorWithSerial extends Navigator {
  serial?: {
    requestPort: () => Promise<SerialPortLike>;
  };
}

const SPEED_OF_SOUND_CM_PER_US = 0.0343; // 343 m/s

export function distanceToEchoUs(cm: number): number {
  return Math.round((2 * cm) / SPEED_OF_SOUND_CM_PER_US);
}

export function mapDistanceToAltitude(cm: number, settings: SensorSettings): number {
  const span = Math.max(1, settings.maxCm - settings.minCm);
  const clamped = Math.min(settings.maxCm, Math.max(settings.minCm, cm));
  const t = (clamped - settings.minCm) / span;
  return settings.invertAxis ? 1 - t : t;
}

export function useUltrasonicSensor(
  source: SensorSource,
  settings: SensorSettings,
  onSourceChange?: (next: SensorSource) => void
) {
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const sourceRef = useRef(source);
  sourceRef.current = source;

  // High-frequency refs for 60fps game & sonar canvas loops
  const targetVirtualCmRef = useRef<number>(22.5);
  const rawDistanceCmRef = useRef<number>(22.5);
  const distanceCmRef = useRef<number>(22.5);
  const normalizedAltitudeRef = useRef<number>(0.5);
  const echoPulseUsRef = useRef<number>(distanceToEchoUs(22.5));

  // Throttled state for UI readouts
  const [displayMetrics, setDisplayMetrics] = useState<SensorDisplayMetrics>({
    distanceCm: 22.5,
    echoUs: distanceToEchoUs(22.5),
    normalizedAltitude: 0.5,
  });

  // Webcam state & refs
  const [webcamStatus, setWebcamStatus] = useState<WebcamStatus>('IDLE');
  const [webcamError, setWebcamError] = useState<string | null>(null);
  const [webcamTrackingMode, setWebcamTrackingMode] = useState<WebcamTrackingMode>('HEIGHT');
  const webcamTrackingModeRef = useRef<WebcamTrackingMode>('HEIGHT');
  webcamTrackingModeRef.current = webcamTrackingMode;

  const webcamVideoRef = useRef<HTMLVideoElement | null>(null);
  const webcamStreamRef = useRef<MediaStream | null>(null);
  const webcamCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgFrameRef = useRef<Uint8ClampedArray | null>(null);
  const prevFrameRef = useRef<Uint8ClampedArray | null>(null);
  const captureNextBgRef = useRef<boolean>(false);
  const webcamCentroidRef = useRef<WebcamCentroid>({
    x: 0.5,
    y: 0.5,
    coverage: 0,
    active: false,
  });

  // Web Serial state & refs
  const [serialStatus, setSerialStatus] = useState<SerialStatus>(() =>
    typeof navigator !== 'undefined' && 'serial' in navigator ? 'DISCONNECTED' : 'UNSUPPORTED'
  );
  const [serialError, setSerialError] = useState<string | null>(null);
  const [serialBaudRate, setSerialBaudRate] = useState<number>(9600);
  const [lastSerialLine, setLastSerialLine] = useState<string>('');
  const serialPortRef = useRef<SerialPortLike | null>(null);
  const serialReaderRef = useRef<ReadableStreamDefaultReader<string> | null>(null);
  const serialAbortRef = useRef<boolean>(false);

  const setVirtualDistanceCm = useCallback((cm: number) => {
    const clamped = Math.min(48, Math.max(2, cm));
    targetVirtualCmRef.current = clamped;
    if (sourceRef.current === 'VIRTUAL') {
      rawDistanceCmRef.current = clamped;
    }
  }, []);

  const nudgeVirtualDistanceCm = useCallback((deltaCm: number) => {
    const next = Math.min(45, Math.max(4, targetVirtualCmRef.current + deltaCm));
    targetVirtualCmRef.current = next;
    if (sourceRef.current === 'VIRTUAL') {
      rawDistanceCmRef.current = next;
    }
  }, []);

  // Stop webcam helper
  const stopWebcam = useCallback(() => {
    if (webcamStreamRef.current) {
      webcamStreamRef.current.getTracks().forEach((track) => track.stop());
      webcamStreamRef.current = null;
    }
    if (webcamVideoRef.current) {
      webcamVideoRef.current.srcObject = null;
    }
    bgFrameRef.current = null;
    prevFrameRef.current = null;
    webcamCentroidRef.current = { x: 0.5, y: 0.5, coverage: 0, active: false };
    setWebcamStatus('IDLE');
    setWebcamError(null);
  }, []);

  // Start webcam helper
  const startWebcam = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setWebcamStatus('ERROR');
      setWebcamError('Camera access is not available in this browser.');
      return;
    }

    stopWebcam();
    setWebcamStatus('REQUESTING');
    setWebcamError(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 320 },
          height: { ideal: 240 },
          facingMode: 'user',
        },
        audio: false,
      });

      webcamStreamRef.current = stream;
      if (webcamVideoRef.current) {
        webcamVideoRef.current.srcObject = stream;
        await webcamVideoRef.current.play().catch(() => {});
      }
      captureNextBgRef.current = true;
      setWebcamStatus('ACTIVE');
    } catch (err) {
      const message =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Camera permission was denied. Allow camera access or use the Virtual Sensor.'
          : 'Could not open camera. Check that no other app is using it.';
      setWebcamStatus('ERROR');
      setWebcamError(message);
    }
  }, [stopWebcam]);

  const calibrateWebcamBackground = useCallback(() => {
    captureNextBgRef.current = true;
  }, []);

  // Attach stream if video element mounts after stream opens
  useEffect(() => {
    if (webcamStatus === 'ACTIVE' && webcamStreamRef.current && webcamVideoRef.current) {
      if (webcamVideoRef.current.srcObject !== webcamStreamRef.current) {
        webcamVideoRef.current.srcObject = webcamStreamRef.current;
        webcamVideoRef.current.play().catch(() => {});
      }
    }
  }, [webcamStatus, source]);

  // Automatically start/stop webcam when switching source
  useEffect(() => {
    if (source === 'WEBCAM') {
      if (webcamStatus === 'IDLE') {
        startWebcam();
      }
    } else if (webcamStatus === 'ACTIVE' || webcamStatus === 'REQUESTING') {
      stopWebcam();
    }
  }, [source, webcamStatus, startWebcam, stopWebcam]);

  // Disconnect serial helper
  const disconnectSerial = useCallback(async () => {
    serialAbortRef.current = true;
    try {
      if (serialReaderRef.current) {
        await serialReaderRef.current.cancel();
        serialReaderRef.current.releaseLock();
        serialReaderRef.current = null;
      }
    } catch {
      // Ignore cancel errors
    }
    try {
      if (serialPortRef.current) {
        await serialPortRef.current.close();
        serialPortRef.current = null;
      }
    } catch {
      // Ignore close errors
    }
    setSerialStatus(
      typeof navigator !== 'undefined' && 'serial' in navigator ? 'DISCONNECTED' : 'UNSUPPORTED'
    );
    setSerialError(null);
  }, []);

  // Connect Web Serial HC-SR04 Arduino / ESP32
  const connectSerial = useCallback(
    async (baud: number = serialBaudRate) => {
      const nav = navigator as NavigatorWithSerial;
      if (!nav.serial) {
        setSerialStatus('UNSUPPORTED');
        setSerialError(
          'Web Serial requires a Chromium desktop browser (Chrome or Edge). Use Virtual Sensor or Webcam here.'
        );
        return;
      }

      await disconnectSerial();
      setSerialStatus('CONNECTING');
      setSerialError(null);
      setSerialBaudRate(baud);
      serialAbortRef.current = false;

      try {
        const port = await nav.serial.requestPort();
        await port.open({ baudRate: baud });
        serialPortRef.current = port;
        setSerialStatus('CONNECTED');
        onSourceChange?.('SERIAL');

        if (!port.readable) {
          throw new Error('Serial port is not readable.');
        }

        const decoder = new TextDecoderStream();
        const readableDone = port.readable.pipeTo(
          decoder.writable as unknown as WritableStream<Uint8Array>
        );
        const reader = decoder.readable.getReader();
        serialReaderRef.current = reader;

        let buffer = '';
        while (!serialAbortRef.current) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value) {
            buffer += value;
            const lines = buffer.split(/\r?\n/);
            buffer = lines.pop() ?? '';

            for (const rawLine of lines) {
              const trimmed = rawLine.trim();
              if (!trimmed) continue;
              setLastSerialLine(trimmed);
              // Parse formats like "18.4", "DIST:18.4", "cm=18.4", "18"
              const match = trimmed.match(/(\d+(?:\.\d+)?)/);
              if (match) {
                const parsed = parseFloat(match[1]);
                if (!Number.isNaN(parsed) && parsed >= 2 && parsed <= 120) {
                  rawDistanceCmRef.current = Math.min(50, Math.max(2, parsed));
                }
              }
            }
          }
        }
        await readableDone.catch(() => {});
      } catch (err) {
        if (serialAbortRef.current) return;
        const msg =
          err instanceof Error && err.name === 'NotFoundError'
            ? 'No serial device selected.'
            : err instanceof Error
              ? err.message
              : 'Failed to open serial port.';
        setSerialStatus('ERROR');
        setSerialError(msg);
      }
    },
    [disconnectSerial, onSourceChange, serialBaudRate]
  );

  // Main 60Hz sensor filtering + webcam vision loop
  useEffect(() => {
    let rafId = 0;
    let lastUiUpdate = 0;
    let lastVisionTick = 0;

    if (!webcamCanvasRef.current && typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = 96;
      c.height = 72;
      webcamCanvasRef.current = c;
    }

    const tick = (now: number) => {
      const cfg = settingsRef.current;

      // 1. Webcam Computer Vision at ~30fps
      if (
        sourceRef.current === 'WEBCAM' &&
        webcamVideoRef.current &&
        webcamVideoRef.current.readyState >= 2 &&
        webcamCanvasRef.current &&
        now - lastVisionTick >= 32
      ) {
        lastVisionTick = now;
        const video = webcamVideoRef.current;
        const canvas = webcamCanvasRef.current;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });

        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.save();
          ctx.scale(-1, 1);
          ctx.drawImage(video, -w, 0, w, h);
          ctx.restore();

          const frame = ctx.getImageData(0, 0, w, h).data;

          if (captureNextBgRef.current || !bgFrameRef.current) {
            bgFrameRef.current = new Uint8ClampedArray(frame);
            prevFrameRef.current = new Uint8ClampedArray(frame);
            captureNextBgRef.current = false;
          } else {
            const bg = bgFrameRef.current;
            const prev = prevFrameRef.current ?? bg;

            let sumX = 0;
            let sumY = 0;
            let totalWeight = 0;
            let activeCount = 0;
            let topBandY = h;

            for (let y = 2; y < h - 2; y++) {
              for (let x = 2; x < w - 2; x++) {
                const idx = (y * w + x) * 4;
                const r = frame[idx];
                const g = frame[idx + 1];
                const b = frame[idx + 2];

                const bgDiff =
                  Math.abs(r - bg[idx]) +
                  Math.abs(g - bg[idx + 1]) +
                  Math.abs(b - bg[idx + 2]);
                const motionDiff =
                  Math.abs(r - prev[idx]) +
                  Math.abs(g - prev[idx + 1]) +
                  Math.abs(b - prev[idx + 2]);

                if (bgDiff > 62 || motionDiff > 48) {
                  activeCount++;
                  // Weight moving pixels higher so waving hand immediately dominates
                  const weight = motionDiff > 48 ? 3.2 : 1.0;
                  sumX += x * weight;
                  sumY += y * weight;
                  totalWeight += weight;
                  if (y < topBandY && motionDiff > 44) {
                    topBandY = y;
                  }
                }
              }
            }

            // Gently adapt background where there is zero motion (slow lighting drift)
            const totalPixels = (w - 4) * (h - 4);
            const coverage = activeCount / totalPixels;

            if (totalWeight > 28) {
              const cx = sumX / totalWeight / w;
              const cy = sumY / totalWeight / h;
              // Blend centroid and upper waving edge slightly for responsive hand raising
              const effectiveY = topBandY < h ? cy * 0.65 + (topBandY / h) * 0.35 : cy;

              webcamCentroidRef.current = {
                x: Math.min(1, Math.max(0, cx)),
                y: Math.min(1, Math.max(0, effectiveY)),
                coverage,
                active: true,
              };

              if (webcamTrackingModeRef.current === 'HEIGHT') {
                // High hand in frame (small y) => larger ultrasonic distance (bird goes UP)
                const normHeight = 1 - Math.min(1, Math.max(0, (effectiveY - 0.14) / 0.72));
                rawDistanceCmRef.current =
                  cfg.minCm + normHeight * (cfg.maxCm - cfg.minCm);
              } else {
                // Proximity mode: larger foreground area (closer hand) => smaller distance cm
                const normClose = Math.min(1, Math.max(0, (coverage - 0.04) / 0.42));
                rawDistanceCmRef.current =
                  cfg.maxCm - normClose * (cfg.maxCm - cfg.minCm);
              }
            } else {
              webcamCentroidRef.current = {
                ...webcamCentroidRef.current,
                coverage,
                active: false,
              };
            }

            prevFrameRef.current = new Uint8ClampedArray(frame);
          }
        }
      }

      // 2. Virtual ultrasonic sensor jitter simulation (realistic HC-SR04 ±0.35 cm noise)
      let sampleCm = rawDistanceCmRef.current;
      if (sourceRef.current === 'VIRTUAL') {
        sampleCm = targetVirtualCmRef.current;
        if (cfg.simulateJitter) {
          sampleCm += (Math.random() - 0.5) * 1.1;
        }
        rawDistanceCmRef.current = sampleCm;
      }

      // 3. Exponential Moving Average (EMA) smoothing filter
      const alpha = Math.min(0.95, Math.max(0.06, cfg.smoothing));
      const smoothed = distanceCmRef.current + (sampleCm - distanceCmRef.current) * alpha;
      distanceCmRef.current = Math.min(50, Math.max(2, smoothed));

      const alt = mapDistanceToAltitude(distanceCmRef.current, cfg);
      normalizedAltitudeRef.current = alt;
      echoPulseUsRef.current = distanceToEchoUs(distanceCmRef.current);

      // 4. Update React display readout at ~20Hz
      if (now - lastUiUpdate >= 50) {
        lastUiUpdate = now;
        setDisplayMetrics({
          distanceCm: distanceCmRef.current,
          echoUs: echoPulseUsRef.current,
          normalizedAltitude: alt,
        });
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Cleanup hardware resources on unmount
  useEffect(() => {
    return () => {
      stopWebcam();
      disconnectSerial();
    };
  }, [stopWebcam, disconnectSerial]);

  return {
    distanceCmRef,
    rawDistanceCmRef,
    normalizedAltitudeRef,
    echoPulseUsRef,
    displayMetrics,
    setVirtualDistanceCm,
    nudgeVirtualDistanceCm,
    webcamStatus,
    webcamError,
    webcamVideoRef,
    webcamCentroidRef,
    webcamTrackingMode,
    setWebcamTrackingMode,
    startWebcam,
    stopWebcam,
    calibrateWebcamBackground,
    serialStatus,
    serialError,
    serialBaudRate,
    setSerialBaudRate,
    lastSerialLine,
    connectSerial,
    disconnectSerial,
  };
}
