import React, { useEffect, useRef } from 'react';
import { Camera, RefreshCw, Usb } from 'lucide-react';
import { FlightMode, SensorSettings, SensorSource } from '../types/game';
import {
  SensorDisplayMetrics,
  SerialStatus,
  WebcamCentroid,
  WebcamStatus,
  WebcamTrackingMode,
} from '../hooks/useUltrasonicSensor';

interface UltrasonicBenchProps {
  source: SensorSource;
  flightMode: FlightMode;
  settings: SensorSettings;
  distanceCmRef: React.MutableRefObject<number>;
  displayMetrics: SensorDisplayMetrics;
  onSetVirtualDistanceCm: (cm: number) => void;
  webcamStatus: WebcamStatus;
  webcamError: string | null;
  webcamVideoRef: React.RefObject<HTMLVideoElement | null>;
  webcamCentroidRef: React.MutableRefObject<WebcamCentroid>;
  webcamTrackingMode: WebcamTrackingMode;
  onWebcamTrackingModeChange: (mode: WebcamTrackingMode) => void;
  onCalibrateWebcam: () => void;
  onRetryWebcam: () => void;
  serialStatus: SerialStatus;
  serialError: string | null;
  onConnectSerial: () => void;
}

const MAX_RULER_CM = 46;
const MIN_RULER_CM = 2;

export const UltrasonicBench: React.FC<UltrasonicBenchProps> = ({
  source,
  flightMode,
  settings,
  distanceCmRef,
  displayMetrics,
  onSetVirtualDistanceCm,
  webcamStatus,
  webcamError,
  webcamVideoRef,
  webcamCentroidRef,
  webcamTrackingMode,
  onWebcamTrackingModeChange,
  onCalibrateWebcam,
  onRetryWebcam,
  serialStatus,
  serialError,
  onConnectSerial,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const webcamOverlayRef = useRef<HTMLCanvasElement | null>(null);
  const isPointerDownRef = useRef(false);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const flightModeRef = useRef(flightMode);
  flightModeRef.current = flightMode;
  const sourceRef = useRef(source);
  sourceRef.current = source;

  // Map Y coordinate in bench canvas to ultrasonic distance in cm
  const updateDistanceFromClientY = (clientY: number) => {
    if (sourceRef.current !== 'VIRTUAL') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const topPad = 28;
    const sensorBaseY = rect.height - 86;
    const usableH = Math.max(40, sensorBaseY - topPad);
    const localY = clientY - rect.top;
    // Top of column = MAX_RULER_CM, right above sensor = MIN_RULER_CM
    const ratioFromBottom = 1 - Math.min(1, Math.max(0, (localY - topPad) / usableH));
    const cm = MIN_RULER_CM + ratioFromBottom * (MAX_RULER_CM - MIN_RULER_CM);
    onSetVirtualDistanceCm(cm);
  };

  // Main 60fps Ultrasonic Sonar Rig renderer
  useEffect(() => {
    let rafId = 0;

    const drawHand = (ctx: CanvasRenderingContext2D, cx: number, y: number, active: boolean) => {
      ctx.save();
      ctx.translate(cx, y);

      // Soft shadow beneath palm
      ctx.fillStyle = 'rgba(15, 23, 42, 0.12)';
      ctx.beginPath();
      ctx.ellipse(0, 7, 36, 5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Stylized flat horizontal hand silhouette (palm facing sensor)
      ctx.fillStyle = active ? '#0F172A' : '#334155';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;

      ctx.beginPath();
      // Wrist on right side extending gently
      ctx.moveTo(42, -7);
      ctx.lineTo(14, -9);
      // Back of hand arch
      ctx.quadraticCurveTo(0, -14, -18, -10);
      // Fingertips pointing left
      ctx.lineTo(-37, -7);
      ctx.quadraticCurveTo(-43, -5, -42, -1);
      ctx.quadraticCurveTo(-41, 3, -34, 3);
      // Palm underside facing the ultrasonic beam
      ctx.lineTo(18, 3);
      // Subtle thumb tuck
      ctx.quadraticCurveTo(28, 3, 42, 1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Acoustic reflection glint on underside of palm
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-24, 5);
      ctx.lineTo(12, 5);
      ctx.stroke();

      ctx.restore();
    };

    const drawHCSR04 = (ctx: CanvasRenderingContext2D, cx: number, baseY: number) => {
      ctx.save();
      ctx.translate(cx, baseY);

      // Brass 4-pin header underneath PCB
      const pinOffsets = [-18, -6, 6, 18];
      const pinLabels = ['VCC', 'TRG', 'ECH', 'GND'];
      ctx.fillStyle = '#D97706';
      pinOffsets.forEach((px, idx) => {
        ctx.fillRect(px - 2, 34, 4, 15);
        ctx.fillStyle = '#64748B';
        ctx.font = '600 8px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(pinLabels[idx], px, 60);
        ctx.fillStyle = '#D97706';
      });

      // PCB board body (classic ultrasonic module cobalt blue)
      ctx.fillStyle = '#1E3A8A';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-72, 6, 144, 30, 5);
      ctx.fill();
      ctx.stroke();

      // Mounting holes
      ctx.fillStyle = '#F8FAFC';
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 1.2;
      [
        [-64, 14],
        [64, 14],
        [-64, 28],
        [64, 28],
      ].forEach(([hx, hy]) => {
        ctx.beginPath();
        ctx.arc(hx, hy, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });

      // Quartz crystal in center
      ctx.fillStyle = '#E2E8F0';
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(-12, 13, 24, 9, 4);
      ctx.fill();
      ctx.stroke();

      // PCB Silkscreen
      ctx.fillStyle = '#E0F2FE';
      ctx.font = '600 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('HC-SR04', 0, 32);
      ctx.fillText('T', -38, 32);
      ctx.fillText('R', 38, 32);

      // Left & Right ultrasonic transducer barrels pointing UP
      [-38, 38].forEach((tx, idx) => {
        const grad = ctx.createLinearGradient(tx - 16, 0, tx + 16, 0);
        grad.addColorStop(0, '#94A3B8');
        grad.addColorStop(0.35, '#F1F5F9');
        grad.addColorStop(0.75, '#CBD5E1');
        grad.addColorStop(1, '#64748B');

        ctx.fillStyle = grad;
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(tx - 15, -14, 30, 26, [4, 4, 2, 2]);
        ctx.fill();
        ctx.stroke();

        // Top acoustic mesh rim
        ctx.fillStyle = idx === 0 ? '#0D9488' : '#D97706';
        ctx.fillRect(tx - 11, -16, 22, 3);
      });

      ctx.restore();
    };

    const render = (now: number) => {
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = window.devicePixelRatio || 1;
        const rect = canvas.getBoundingClientRect();
        const w = Math.max(100, Math.floor(rect.width));
        const h = Math.max(200, Math.floor(rect.height));

        if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
          canvas.width = Math.floor(w * dpr);
          canvas.height = Math.floor(h * dpr);
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);

          // Crisp light drafting background
          ctx.fillStyle = '#F8FAFC';
          ctx.fillRect(0, 0, w, h);

          const cfg = settingsRef.current;
          const mode = flightModeRef.current;
          const topPad = 28;
          const sensorBaseY = h - 82;
          const usableH = Math.max(60, sensorBaseY - topPad);
          const centerX = w * 0.56;

          const cmToY = (cm: number) => {
            const clamped = Math.min(MAX_RULER_CM, Math.max(MIN_RULER_CM, cm));
            const ratio = (clamped - MIN_RULER_CM) / (MAX_RULER_CM - MIN_RULER_CM);
            return sensorBaseY - 18 - ratio * (usableH - 18);
          };

          // Active flight envelope highlight band (minCm..maxCm)
          const minY = cmToY(cfg.minCm);
          const maxY = cmToY(cfg.maxCm);
          ctx.fillStyle = 'rgba(13, 148, 136, 0.055)';
          ctx.fillRect(46, maxY, w - 58, Math.max(1, minY - maxY));

          // Boundary hairlines for active flight zone
          ctx.strokeStyle = 'rgba(13, 148, 136, 0.28)';
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(46, maxY);
          ctx.lineTo(w - 12, maxY);
          ctx.moveTo(46, minY);
          ctx.lineTo(w - 12, minY);
          ctx.stroke();
          ctx.setLineDash([]);

          // Centimeter ruler ticks on left margin
          ctx.font = '500 10px "JetBrains Mono", monospace';
          ctx.textAlign = 'right';
          ctx.textBaseline = 'middle';
          for (let cm = 5; cm <= 45; cm += 5) {
            const ty = cmToY(cm);
            const isMajor = cm % 10 === 0;
            ctx.strokeStyle = isMajor ? '#94A3B8' : '#CBD5E1';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(38, ty);
            ctx.lineTo(isMajor ? 48 : 44, ty);
            ctx.stroke();

            if (isMajor) {
              ctx.fillStyle = '#64748B';
              ctx.fillText(`${cm}`, 34, ty);
            }
          }
          ctx.fillStyle = '#94A3B8';
          ctx.font = '500 9px "JetBrains Mono", monospace';
          ctx.fillText('cm', 34, 14);

          // In FLAP mode, render the horizontal wave-trigger threshold line
          if (mode === 'FLAP') {
            const trigY = cmToY(cfg.flapThresholdCm);
            ctx.strokeStyle = '#DC2626';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([5, 4]);
            ctx.beginPath();
            ctx.moveTo(46, trigY);
            ctx.lineTo(w - 12, trigY);
            ctx.stroke();
            ctx.setLineDash([]);

            ctx.fillStyle = '#DC2626';
            ctx.font = '600 9px "Plus Jakarta Sans", sans-serif';
            ctx.textAlign = 'right';
            ctx.fillText(`Flap zone < ${cfg.flapThresholdCm} cm`, w - 14, trigY - 8);
          }

          // Current hand position
          const currentCm = distanceCmRef.current;
          const handY = cmToY(currentCm);
          const emitterY = sensorBaseY - 16;
          const beamSpan = Math.max(12, emitterY - handY);

          // Cone beam subtle fill between HC-SR04 and hand
          const coneGrad = ctx.createLinearGradient(0, emitterY, 0, handY);
          coneGrad.addColorStop(0, 'rgba(13, 148, 136, 0.14)');
          coneGrad.addColorStop(1, 'rgba(13, 148, 136, 0.03)');
          ctx.fillStyle = coneGrad;
          ctx.beginPath();
          ctx.moveTo(centerX - 38, emitterY);
          ctx.lineTo(centerX - 44, handY + 5);
          ctx.lineTo(centerX + 44, handY + 5);
          ctx.lineTo(centerX + 38, emitterY);
          ctx.closePath();
          ctx.fill();

          // Animated outgoing 40 kHz sonar waves (T -> Hand) & reflected echoes (Hand -> R)
          const cycleMs = 950;
          const waveCount = 4;
          for (let i = 0; i < waveCount; i++) {
            const phase = ((now / cycleMs) + i / waveCount) % 1;

            // Outgoing pulse from Transmitter (left barrel)
            const outY = emitterY - phase * beamSpan;
            const outRadius = 10 + phase * 26;
            const outAlpha = (1 - phase) * 0.72;
            ctx.strokeStyle = `rgba(13, 148, 136, ${outAlpha.toFixed(3)})`;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(centerX - 24 + phase * 18, outY + outRadius * 0.45, outRadius, Math.PI * 1.18, Math.PI * 1.82);
            ctx.stroke();

            // Returning echo pulse to Receiver (right barrel)
            const echoPhase = (phase + 0.5) % 1;
            const echoY = handY + 6 + echoPhase * beamSpan;
            const echoRadius = 10 + (1 - echoPhase) * 22;
            const echoAlpha = (1 - echoPhase) * 0.65;
            ctx.strokeStyle = `rgba(217, 119, 6, ${echoAlpha.toFixed(3)})`;
            ctx.lineWidth = 1.75;
            ctx.beginPath();
            ctx.arc(centerX + 24 - (1 - echoPhase) * 18, echoY - echoRadius * 0.45, echoRadius, Math.PI * 0.18, Math.PI * 0.82);
            ctx.stroke();
          }

          // Vertical distance dimension line on right side
          ctx.strokeStyle = '#94A3B8';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(w - 18, handY + 4);
          ctx.lineTo(w - 18, emitterY);
          ctx.stroke();

          // Horizontal alignment pointer from ruler to hand
          ctx.strokeStyle = '#0D9488';
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.moveTo(46, handY);
          ctx.lineTo(centerX - 48, handY);
          ctx.stroke();

          // Render HC-SR04 hardware module at bottom
          drawHCSR04(ctx, centerX, sensorBaseY);

          // Render hand silhouette at live ultrasonic distance
          drawHand(ctx, centerX, handY, sourceRef.current === 'VIRTUAL');

          ctx.restore();
        }
      }

      // Draw live hand-tracking crosshair on webcam preview overlay if active
      if (sourceRef.current === 'WEBCAM' && webcamOverlayRef.current) {
        const oc = webcamOverlayRef.current;
        const octx = oc.getContext('2d');
        if (octx) {
          octx.clearRect(0, 0, oc.width, oc.height);
          const c = webcamCentroidRef.current;
          const cy = c.y * oc.height;
          const cx = c.x * oc.width;

          // Horizontal tracked height guide
          octx.strokeStyle = c.active ? '#0D9488' : 'rgba(148, 163, 184, 0.7)';
          octx.lineWidth = 2;
          octx.beginPath();
          octx.moveTo(0, cy);
          octx.lineTo(oc.width, cy);
          octx.stroke();

          // Crosshair ring
          octx.strokeStyle = c.active ? '#F59E0B' : '#94A3B8';
          octx.lineWidth = 2;
          octx.beginPath();
          octx.arc(cx, cy, 10, 0, Math.PI * 2);
          octx.stroke();
        }
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [distanceCmRef, webcamCentroidRef]);

  return (
    <aside className="flex flex-col bg-white border border-slate-200 rounded-xl overflow-hidden h-full">
      {/* Top Instrument Header */}
      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 leading-tight">
            Ultrasonic Sensor Rig
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {source === 'VIRTUAL' && 'Move pointer or finger up and down over the beam'}
            {source === 'WEBCAM' && 'Wave your hand in front of the camera'}
            {source === 'SERIAL' && 'Streaming distance over USB Serial'}
          </p>
        </div>
        <span className="font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap shrink-0">
          40 kHz
        </span>
      </div>

      {/* Live Tabular Readout Strip (No Pills) */}
      <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/70 grid grid-cols-3 gap-3">
        <div>
          <div className="text-[11px] font-medium text-slate-500">Distance</div>
          <div className="font-mono text-lg font-semibold text-teal-700 tabular-nums leading-tight mt-0.5">
            {displayMetrics.distanceCm.toFixed(1)} <span className="text-xs font-normal text-slate-500">cm</span>
          </div>
        </div>
        <div>
          <div className="text-[11px] font-medium text-slate-500">Echo Pulse</div>
          <div className="font-mono text-lg font-semibold text-slate-900 tabular-nums leading-tight mt-0.5">
            {displayMetrics.echoUs.toLocaleString()} <span className="text-xs font-normal text-slate-500">µs</span>
          </div>
        </div>
        <div>
          <div className="text-[11px] font-medium text-slate-500">Altitude</div>
          <div className="font-mono text-lg font-semibold text-slate-900 tabular-nums leading-tight mt-0.5">
            {Math.round(displayMetrics.normalizedAltitude * 100)}
            <span className="text-xs font-normal text-slate-500">%</span>
          </div>
        </div>
      </div>

      {/* Optional Webcam Preview Box when Webcam Source Selected */}
      {source === 'WEBCAM' && (
        <div className="px-4 pt-4 pb-2 border-b border-slate-100">
          <div className="relative rounded-lg overflow-hidden bg-slate-900 aspect-[4/3] w-full">
            <video
              ref={webcamVideoRef}
              playsInline
              muted
              className="w-full h-full object-cover scale-x-[-1]"
            />
            <canvas
              ref={webcamOverlayRef}
              width={240}
              height={180}
              className="absolute inset-0 w-full h-full pointer-events-none"
            />
            {webcamStatus !== 'ACTIVE' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center bg-slate-900/85 text-white">
                <Camera className="w-5 h-5 text-teal-400 mb-2" />
                <p className="text-xs text-slate-200 max-w-[220px]">
                  {webcamStatus === 'REQUESTING'
                    ? 'Requesting camera permission...'
                    : webcamError || 'Camera inactive'}
                </p>
                {webcamStatus === 'ERROR' && (
                  <button
                    type="button"
                    onClick={onRetryWebcam}
                    className="mt-3 px-3 py-1.5 text-xs font-medium bg-teal-600 hover:bg-teal-500 text-white rounded-md transition-colors whitespace-nowrap"
                  >
                    Try Again
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => onWebcamTrackingModeChange('HEIGHT')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  webcamTrackingMode === 'HEIGHT'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Hand Height
              </button>
              <button
                type="button"
                onClick={() => onWebcamTrackingModeChange('PROXIMITY')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  webcamTrackingMode === 'PROXIMITY'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Near / Far
              </button>
            </div>
            <button
              type="button"
              onClick={onCalibrateWebcam}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 hover:text-slate-900 border border-slate-200 hover:border-slate-300 rounded-md transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Calibrate Room
            </button>
          </div>
        </div>
      )}

      {/* Optional Serial Status Prompt when USB Serial Source Selected but Disconnected */}
      {source === 'SERIAL' && serialStatus !== 'CONNECTED' && (
        <div className="px-4 py-3 border-b border-slate-100 bg-amber-50/70">
          <div className="flex items-start justify-between gap-3">
            <p className="text-xs text-slate-700 leading-relaxed">
              {serialError ||
                'Connect an Arduino or ESP32 streaming HC-SR04 centimeter readings over USB.'}
            </p>
            <button
              type="button"
              onClick={onConnectSerial}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Usb className="w-3.5 h-3.5" />
              Connect
            </button>
          </div>
        </div>
      )}

      {/* Interactive Ultrasonic Sonar Column Canvas */}
      <div
        className={`relative flex-1 min-h-[290px] select-none touch-none ${
          source === 'VIRTUAL' ? 'cursor-ns-resize' : 'cursor-default'
        }`}
        onPointerMove={(e) => {
          if (source === 'VIRTUAL') {
            updateDistanceFromClientY(e.clientY);
          }
        }}
        onPointerDown={(e) => {
          if (source === 'VIRTUAL') {
            isPointerDownRef.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            updateDistanceFromClientY(e.clientY);
          }
        }}
        onPointerUp={() => {
          isPointerDownRef.current = false;
        }}
      >
        <canvas ref={canvasRef} className="w-full h-full block" />
      </div>

      {/* Footer legend — clean unboxed metadata */}
      <div className="px-5 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
        <span>Active range: {settings.minCm}–{settings.maxCm} cm</span>
        <span className="font-mono tabular-nums">
          {settings.invertAxis ? 'Inverted axis' : 'Higher = Up'}
        </span>
      </div>
    </aside>
  );
};
