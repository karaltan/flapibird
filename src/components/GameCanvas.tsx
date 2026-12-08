import React, { useCallback, useEffect, useRef } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import {
  DIFFICULTY_PRESETS,
  Difficulty,
  FlightMode,
  GameState,
  SensorSettings,
  SensorSource,
} from '../types/game';
import { soundEngine } from '../utils/sound';

interface GameCanvasProps {
  gameState: GameState;
  onGameStateChange: (next: GameState) => void;
  difficulty: Difficulty;
  flightMode: FlightMode;
  sensorSource: SensorSource;
  sensorSettings: SensorSettings;
  distanceCmRef: React.MutableRefObject<number>;
  normalizedAltitudeRef: React.MutableRefObject<number>;
  onSetVirtualDistanceCm: (cm: number) => void;
  score: number;
  bestScore: number;
  isNewBest: boolean;
  lastRunAvgCm: number;
  onScoreChange: (score: number) => void;
  onGameOver: (finalScore: number, avgDistanceCm: number) => void;
}

interface Pipe {
  x: number;
  gapY: number; // center Y of the gap
  gapHeight: number;
  passed: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  life: number;
  maxLife: number;
}

const WORLD_W = 760;
const WORLD_H = 520;
const GROUND_H = 66;
const PLAYABLE_H = WORLD_H - GROUND_H;
const BIRD_X = 195;
const BIRD_RADIUS = 16;
const PIPE_W = 68;

export const GameCanvas: React.FC<GameCanvasProps> = ({
  gameState,
  onGameStateChange,
  difficulty,
  flightMode,
  sensorSource,
  sensorSettings,
  distanceCmRef,
  normalizedAltitudeRef,
  onSetVirtualDistanceCm,
  score,
  bestScore,
  isNewBest,
  lastRunAvgCm,
  onScoreChange,
  onGameOver,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Sync props to refs for zero-lag 60fps loop
  const gameStateRef = useRef(gameState);
  gameStateRef.current = gameState;
  const difficultyRef = useRef(difficulty);
  difficultyRef.current = difficulty;
  const flightModeRef = useRef(flightMode);
  flightModeRef.current = flightMode;
  const sensorSourceRef = useRef(sensorSource);
  sensorSourceRef.current = sensorSource;
  const sensorSettingsRef = useRef(sensorSettings);
  sensorSettingsRef.current = sensorSettings;

  // Mutable simulation state inside ref
  const simRef = useRef({
    birdY: PLAYABLE_H * 0.48,
    birdVy: 0,
    wingPhase: 0,
    pipes: [] as Pipe[],
    particles: [] as Particle[],
    floatingTexts: [] as FloatingText[],
    groundScroll: 0,
    cloudScroll: 0,
    hillScroll: 0,
    score: 0,
    shakeTime: 0,
    sonarRingPhase: 0,
    // For FLAP mode gesture detection
    prevDistCm: 22.5,
    wasInFlapZone: false,
    flapCooldown: 0,
    // Run telemetry
    distanceSum: 0,
    distanceSamples: 0,
  });

  const spawnPipe = useCallback((startX: number, prevGapY?: number): Pipe => {
    const preset = DIFFICULTY_PRESETS[difficultyRef.current];
    const margin = 56 + preset.pipeGap * 0.5;
    const minY = margin;
    const maxY = PLAYABLE_H - margin;

    let gapY: number;
    if (prevGapY !== undefined) {
      // Constrain consecutive pipe height change so every gap is smoothly reachable
      const maxDelta = 155;
      const low = Math.max(minY, prevGapY - maxDelta);
      const high = Math.min(maxY, prevGapY + maxDelta);
      gapY = low + Math.random() * (high - low);
    } else {
      gapY = PLAYABLE_H * 0.36 + Math.random() * (PLAYABLE_H * 0.28);
    }

    return {
      x: startX,
      gapY,
      gapHeight: preset.pipeGap,
      passed: false,
    };
  }, []);

  const resetSimulation = useCallback(() => {
    const alt = normalizedAltitudeRef.current;
    const initialY = 34 + (1 - alt) * (PLAYABLE_H - 68);
    const preset = DIFFICULTY_PRESETS[difficultyRef.current];

    const firstPipe = spawnPipe(WORLD_W + 140);
    const secondPipe = spawnPipe(firstPipe.x + preset.pipeInterval, firstPipe.gapY);
    const thirdPipe = spawnPipe(secondPipe.x + preset.pipeInterval, secondPipe.gapY);

    simRef.current = {
      birdY: initialY,
      birdVy: 0,
      wingPhase: 0,
      pipes: [firstPipe, secondPipe, thirdPipe],
      particles: [],
      floatingTexts: [],
      groundScroll: 0,
      cloudScroll: simRef.current.cloudScroll,
      hillScroll: simRef.current.hillScroll,
      score: 0,
      shakeTime: 0,
      sonarRingPhase: 0,
      prevDistCm: distanceCmRef.current,
      wasInFlapZone: distanceCmRef.current < sensorSettingsRef.current.flapThresholdCm,
      flapCooldown: 0,
      distanceSum: 0,
      distanceSamples: 0,
    };
    onScoreChange(0);
  }, [distanceCmRef, normalizedAltitudeRef, onScoreChange, spawnPipe]);

  const startGame = useCallback(() => {
    resetSimulation();
    soundEngine.playSonarPing();
    onGameStateChange('PLAYING');
  }, [onGameStateChange, resetSimulation]);

  const triggerManualFlap = useCallback(() => {
    if (gameStateRef.current !== 'PLAYING') return;
    if (flightModeRef.current !== 'FLAP') return;
    const preset = DIFFICULTY_PRESETS[difficultyRef.current];
    simRef.current.birdVy = preset.flapImpulse;
    simRef.current.flapCooldown = 0.2;
    soundEngine.playSonarPing();

    // Subtle sonar feather burst on flap
    for (let i = 0; i < 6; i++) {
      simRef.current.particles.push({
        x: BIRD_X - 8,
        y: simRef.current.birdY + 6,
        vx: -50 - Math.random() * 60,
        vy: 30 + Math.random() * 70,
        life: 0.35,
        maxLife: 0.35,
        size: 3 + Math.random() * 2,
        color: '#14B8A6',
      });
    }
  }, []);

  // Keyboard shortcuts: Space/Enter start/restart/flap, P/Esc pause
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.code === 'Space') {
        e.preventDefault();
        if (gameStateRef.current === 'TITLE_MENU' || gameStateRef.current === 'GAME_OVER') {
          startGame();
        } else if (gameStateRef.current === 'PAUSED') {
          onGameStateChange('PLAYING');
        } else if (gameStateRef.current === 'PLAYING' && flightModeRef.current === 'FLAP') {
          triggerManualFlap();
        }
      } else if (e.code === 'KeyP' || e.code === 'Escape') {
        if (gameStateRef.current === 'PLAYING') {
          onGameStateChange('PAUSED');
        } else if (gameStateRef.current === 'PAUSED') {
          onGameStateChange('PLAYING');
        }
      } else if (e.code === 'Enter') {
        if (gameStateRef.current === 'TITLE_MENU' || gameStateRef.current === 'GAME_OVER') {
          startGame();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onGameStateChange, startGame, triggerManualFlap]);

  // Pointer vertical tracking directly on the game arena in Virtual Sensor mode
  const handleArenaPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (sensorSourceRef.current !== 'VIRTUAL') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const usableH = rect.height * (PLAYABLE_H / WORLD_H);
    const localY = e.clientY - rect.top;
    const altFromBottom = 1 - Math.min(1, Math.max(0, (localY - 18) / Math.max(40, usableH - 36)));
    const cfg = sensorSettingsRef.current;
    const effectiveT = cfg.invertAxis ? 1 - altFromBottom : altFromBottom;
    const cm = cfg.minCm + effectiveT * (cfg.maxCm - cfg.minCm);
    onSetVirtualDistanceCm(cm);
  };

  // Main 60fps Canvas Game Loop
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const triggerCollision = () => {
      const s = simRef.current;
      s.shakeTime = 0.28;
      soundEngine.playCrash();

      for (let i = 0; i < 18; i++) {
        const angle = (Math.PI * 2 * i) / 18 + Math.random() * 0.25;
        const speed = 70 + Math.random() * 170;
        s.particles.push({
          x: BIRD_X,
          y: s.birdY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 40,
          life: 0.55 + Math.random() * 0.25,
          maxLife: 0.8,
          size: 3 + Math.random() * 4,
          color: i % 3 === 0 ? '#0D9488' : i % 2 === 0 ? '#F59E0B' : '#FEF3C7',
        });
      }

      const avgCm =
        s.distanceSamples > 0 ? s.distanceSum / s.distanceSamples : distanceCmRef.current;
      onGameOver(s.score, avgCm);
    };

    const drawClouds = (ctx: CanvasRenderingContext2D, scroll: number) => {
      const clouds = [
        { x: 110, y: 78, s: 1.0 },
        { x: 340, y: 54, s: 0.78 },
        { x: 560, y: 94, s: 1.15 },
        { x: 760, y: 66, s: 0.86 },
      ];
      ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
      clouds.forEach((c) => {
        const x = ((c.x - scroll) % (WORLD_W + 180) + (WORLD_W + 180)) % (WORLD_W + 180) - 90;
        ctx.save();
        ctx.translate(x, c.y);
        ctx.scale(c.s, c.s);
        ctx.beginPath();
        ctx.arc(0, 0, 22, 0, Math.PI * 2);
        ctx.arc(20, -6, 26, 0, Math.PI * 2);
        ctx.arc(44, -2, 20, 0, Math.PI * 2);
        ctx.arc(22, 8, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });
    };

    const drawHills = (ctx: CanvasRenderingContext2D, scroll: number) => {
      // Far muted teal ridge
      ctx.fillStyle = '#CCFBF1';
      ctx.beginPath();
      ctx.moveTo(0, PLAYABLE_H);
      for (let x = 0; x <= WORLD_W + 40; x += 20) {
        const wx = x + scroll * 0.35;
        const y = PLAYABLE_H - 48 - Math.sin(wx * 0.008) * 26 - Math.cos(wx * 0.017) * 12;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(WORLD_W, PLAYABLE_H);
      ctx.closePath();
      ctx.fill();

      // Closer soft sage ridge
      ctx.fillStyle = '#99F6E4';
      ctx.beginPath();
      ctx.moveTo(0, PLAYABLE_H);
      for (let x = 0; x <= WORLD_W + 40; x += 20) {
        const wx = x + scroll * 0.65;
        const y = PLAYABLE_H - 22 - Math.sin(wx * 0.012 + 1.4) * 18;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(WORLD_W, PLAYABLE_H);
      ctx.closePath();
      ctx.fill();
    };

    const drawPipe = (ctx: CanvasRenderingContext2D, pipe: Pipe) => {
      const topH = Math.max(0, pipe.gapY - pipe.gapHeight / 2);
      const bottomY = pipe.gapY + pipe.gapHeight / 2;
      const bottomH = Math.max(0, PLAYABLE_H - bottomY);

      const bodyGrad = ctx.createLinearGradient(pipe.x, 0, pipe.x + PIPE_W, 0);
      bodyGrad.addColorStop(0, '#0F766E');
      bodyGrad.addColorStop(0.22, '#14B8A6');
      bodyGrad.addColorStop(0.45, '#2DD4BF');
      bodyGrad.addColorStop(0.75, '#0D9488');
      bodyGrad.addColorStop(1, '#115E59');

      const capH = 24;
      const capOverhang = 5;

      // Top Pipe
      if (topH > 0) {
        ctx.fillStyle = bodyGrad;
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 2;
        ctx.fillRect(pipe.x, -2, PIPE_W, topH + 2);
        ctx.strokeRect(pipe.x, -2, PIPE_W, topH + 2);

        // Top Cap
        ctx.fillStyle = bodyGrad;
        ctx.beginPath();
        ctx.roundRect(
          pipe.x - capOverhang,
          Math.max(0, topH - capH),
          PIPE_W + capOverhang * 2,
          capH,
          4
        );
        ctx.fill();
        ctx.stroke();

        // Subtle inner highlight line
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.fillRect(pipe.x + 9, 0, 7, Math.max(0, topH - capH));
      }

      // Bottom Pipe
      if (bottomH > 0) {
        ctx.fillStyle = bodyGrad;
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 2;
        ctx.fillRect(pipe.x, bottomY, PIPE_W, bottomH + 2);
        ctx.strokeRect(pipe.x, bottomY, PIPE_W, bottomH + 2);

        // Bottom Cap
        ctx.fillStyle = bodyGrad;
        ctx.beginPath();
        ctx.roundRect(pipe.x - capOverhang, bottomY, PIPE_W + capOverhang * 2, capH, 4);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.fillRect(pipe.x + 9, bottomY + capH, 7, Math.max(0, bottomH - capH));
      }
    };

    const drawBird = (
      ctx: CanvasRenderingContext2D,
      x: number,
      y: number,
      vy: number,
      wingPhase: number,
      sonarPhase: number
    ) => {
      // Subtle downward sonar lock ripple under bird
      const ringRadius = 10 + sonarPhase * 24;
      const ringAlpha = (1 - sonarPhase) * 0.45;
      ctx.strokeStyle = `rgba(13, 148, 136, ${ringAlpha.toFixed(3)})`;
      ctx.lineWidth = 1.75;
      ctx.beginPath();
      ctx.ellipse(x, y + 19 + sonarPhase * 12, ringRadius * 0.85, ringRadius * 0.28, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.save();
      ctx.translate(x, y);
      const tilt = Math.max(-0.48, Math.min(0.68, vy * 0.00145));
      ctx.rotate(tilt);

      // Tail feathers
      ctx.fillStyle = '#D97706';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-14, -2);
      ctx.lineTo(-24, -8);
      ctx.lineTo(-21, 0);
      ctx.lineTo(-24, 7);
      ctx.lineTo(-14, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Main body
      const bodyGrad = ctx.createRadialGradient(-3, -5, 2, 0, 0, 20);
      bodyGrad.addColorStop(0, '#FDE047');
      bodyGrad.addColorStop(0.55, '#F59E0B');
      bodyGrad.addColorStop(1, '#D97706');

      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.ellipse(0, 0, 19, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Cream chest highlight
      ctx.fillStyle = '#FEF3C7';
      ctx.beginPath();
      ctx.ellipse(3, 6, 12, 7, -0.1, 0, Math.PI * 2);
      ctx.fill();

      // Crisp beak
      ctx.fillStyle = '#EA580C';
      ctx.beginPath();
      ctx.moveTo(15, -3);
      ctx.lineTo(26, 2);
      ctx.lineTo(15, 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Expressive eye
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(8, -5, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(9.8, -5, 2.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(10.6, -6.2, 1, 0, Math.PI * 2);
      ctx.fill();

      // Animated flapping wing
      const wingLift = Math.sin(wingPhase) * 8;
      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.moveTo(-9, -1);
      ctx.quadraticCurveTo(-2, -11 - wingLift, 7, -1);
      ctx.quadraticCurveTo(0, 9 - wingLift * 0.4, -9, 3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const s = simRef.current;
      const state = gameStateRef.current;
      const preset = DIFFICULTY_PRESETS[difficultyRef.current];
      const mode = flightModeRef.current;
      const cfg = sensorSettingsRef.current;
      const alt = normalizedAltitudeRef.current; // 0 bottom .. 1 top
      const targetY = 30 + (1 - alt) * (PLAYABLE_H - 60);

      s.sonarRingPhase = (s.sonarRingPhase + dt * 1.45) % 1;
      if (s.shakeTime > 0) {
        s.shakeTime = Math.max(0, s.shakeTime - dt);
      }

      // Physics update
      if (state === 'TITLE_MENU') {
        // Bird smoothly previews live ultrasonic sensor height on title screen!
        s.cloudScroll += dt * 16;
        s.hillScroll += dt * 28;
        s.groundScroll = (s.groundScroll + dt * 75) % 40;
        const previewTarget = targetY + Math.sin(now * 0.004) * 5;
        const prevY = s.birdY;
        s.birdY += (previewTarget - s.birdY) * Math.min(1, dt * 10);
        s.birdVy = (s.birdY - prevY) / dt;
        s.wingPhase += dt * 13;
      } else if (state === 'PLAYING') {
        s.cloudScroll += dt * 22;
        s.hillScroll += dt * 45;
        s.groundScroll = (s.groundScroll + dt * preset.pipeSpeed) % 40;

        s.distanceSum += distanceCmRef.current;
        s.distanceSamples += 1;

        if (mode === 'ALTITUDE') {
          // Critically-damped spring tracking ultrasonic target altitude
          const k = preset.altitudeResponsiveness;
          const prevY = s.birdY;
          s.birdY += (targetY - s.birdY) * Math.min(1, dt * k);
          s.birdVy = (s.birdY - prevY) / dt;
          s.wingPhase += dt * (11 + Math.min(12, Math.abs(s.birdVy) * 0.03));
        } else {
          // Wave-to-Flap classic gravity mode
          if (s.flapCooldown > 0) s.flapCooldown -= dt;

          const curDist = distanceCmRef.current;
          const distDelta = curDist - s.prevDistCm;
          const inFlapZone = curDist <= cfg.flapThresholdCm;

          // Trigger flap when hand dips into the close zone OR makes a swift downward wave
          if (
            s.flapCooldown <= 0 &&
            ((inFlapZone && !s.wasInFlapZone) || distDelta < -2.6)
          ) {
            s.birdVy = preset.flapImpulse;
            s.flapCooldown = 0.24;
            soundEngine.playSonarPing();
            for (let i = 0; i < 6; i++) {
              s.particles.push({
                x: BIRD_X - 8,
                y: s.birdY + 6,
                vx: -50 - Math.random() * 60,
                vy: 30 + Math.random() * 70,
                life: 0.35,
                maxLife: 0.35,
                size: 3 + Math.random() * 2,
                color: '#14B8A6',
              });
            }
          }
          s.wasInFlapZone = inFlapZone;
          s.prevDistCm = curDist;

          s.birdVy += preset.gravity * dt;
          s.birdVy = Math.min(540, s.birdVy);
          s.birdY += s.birdVy * dt;
          s.wingPhase += dt * (s.birdVy < 0 ? 22 : 9);
        }

        // Ceiling clamp / ground collision
        if (s.birdY < BIRD_RADIUS + 2) {
          s.birdY = BIRD_RADIUS + 2;
          if (s.birdVy < 0) s.birdVy = 0;
        }
        if (s.birdY + BIRD_RADIUS >= PLAYABLE_H) {
          s.birdY = PLAYABLE_H - BIRD_RADIUS;
          triggerCollision();
        }

        // Update pipes and check scoring + collisions
        let collided = false;
        for (let i = 0; i < s.pipes.length; i++) {
          const p = s.pipes[i];
          p.x -= preset.pipeSpeed * dt;

          // Score check
          if (!p.passed && p.x + PIPE_W < BIRD_X) {
            p.passed = true;
            s.score += 1;
            onScoreChange(s.score);
            soundEngine.playScore(s.score);
            s.floatingTexts.push({
              x: BIRD_X + 12,
              y: s.birdY - 22,
              text: '+1',
              life: 0.75,
              maxLife: 0.75,
            });
          }

          // Forgiving circular hitbox check against top & bottom pipe rects
          const hitR = BIRD_RADIUS - 2.5;
          const withinX = BIRD_X + hitR > p.x && BIRD_X - hitR < p.x + PIPE_W;
          if (withinX) {
            const topEdge = p.gapY - p.gapHeight / 2;
            const bottomEdge = p.gapY + p.gapHeight / 2;
            if (s.birdY - hitR < topEdge || s.birdY + hitR > bottomEdge) {
              collided = true;
            }
          }
        }

        // Recycle pipes off-screen
        if (s.pipes.length > 0 && s.pipes[0].x + PIPE_W < -30) {
          s.pipes.shift();
          const lastPipe = s.pipes[s.pipes.length - 1];
          s.pipes.push(spawnPipe(lastPipe.x + preset.pipeInterval, lastPipe.gapY));
        }

        if (collided && gameStateRef.current === 'PLAYING') {
          triggerCollision();
        }
      }

      // Update particles & floating texts even during Game Over for smooth settle
      if (state !== 'PAUSED') {
        s.particles = s.particles.filter((pt) => {
          pt.life -= dt;
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.vy += 320 * dt;
          return pt.life > 0;
        });

        s.floatingTexts = s.floatingTexts.filter((ft) => {
          ft.life -= dt;
          ft.y -= 36 * dt;
          return ft.life > 0;
        });
      }

      // Render Canvas
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = window.devicePixelRatio || 1;
        const targetW = Math.floor(WORLD_W * dpr);
        const targetH = Math.floor(WORLD_H * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);

          // Micro camera shake on collision
          if (s.shakeTime > 0) {
            const intensity = (s.shakeTime / 0.28) * 6;
            ctx.translate(
              (Math.random() - 0.5) * intensity * 2,
              (Math.random() - 0.5) * intensity * 2
            );
          }

          // 1. Daylight atmospheric sky
          const skyGrad = ctx.createLinearGradient(0, 0, 0, PLAYABLE_H);
          skyGrad.addColorStop(0, '#BAE6FD');
          skyGrad.addColorStop(0.58, '#E0F2FE');
          skyGrad.addColorStop(1, '#FEFCE8');
          ctx.fillStyle = skyGrad;
          ctx.fillRect(0, 0, WORLD_W, PLAYABLE_H);

          // 2. Parallax clouds & rolling hills
          drawClouds(ctx, s.cloudScroll);
          drawHills(ctx, s.hillScroll);

          // 3. Subtle ultrasonic altitude gridlines on left edge
          ctx.font = '500 10px "JetBrains Mono", monospace';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          const cmMarks = [
            cfg.minCm,
            Math.round((cfg.minCm + cfg.maxCm) * 0.33),
            Math.round((cfg.minCm + cfg.maxCm) * 0.66),
            cfg.maxCm,
          ];
          cmMarks.forEach((markCm) => {
            const span = Math.max(1, cfg.maxCm - cfg.minCm);
            const rawT = (markCm - cfg.minCm) / span;
            const t = cfg.invertAxis ? 1 - rawT : rawT;
            const gy = 30 + (1 - t) * (PLAYABLE_H - 60);

            ctx.strokeStyle = 'rgba(15, 23, 42, 0.06)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(46, gy);
            ctx.lineTo(WORLD_W, gy);
            ctx.stroke();

            ctx.fillStyle = 'rgba(15, 23, 42, 0.38)';
            ctx.fillText(`${markCm}cm`, 10, gy);
          });

          // 4. Ultrasonic live altitude target indicator (in ALTITUDE mode)
          if (mode === 'ALTITUDE') {
            ctx.strokeStyle = 'rgba(13, 148, 136, 0.35)';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.moveTo(48, targetY);
            ctx.lineTo(BIRD_X - 28, targetY);
            ctx.stroke();
            ctx.setLineDash([]);

            // Small teal triangle pointer at left guide rail
            ctx.fillStyle = '#0D9488';
            ctx.beginPath();
            ctx.moveTo(48, targetY);
            ctx.lineTo(41, targetY - 4);
            ctx.lineTo(41, targetY + 4);
            ctx.closePath();
            ctx.fill();
          }

          // 5. Pipes
          s.pipes.forEach((pipe) => drawPipe(ctx, pipe));

          // 6. Ground track
          ctx.fillStyle = '#E2E8F0';
          ctx.fillRect(0, PLAYABLE_H, WORLD_W, GROUND_H);

          // Top grass / architectural rim
          ctx.fillStyle = '#0F766E';
          ctx.fillRect(0, PLAYABLE_H, WORLD_W, 10);
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(0, PLAYABLE_H, WORLD_W, 2);

          // Scrolling chevron track pattern on ground
          ctx.fillStyle = '#CBD5E1';
          for (let gx = -40; gx < WORLD_W + 40; gx += 40) {
            const xPos = gx - s.groundScroll;
            ctx.beginPath();
            ctx.moveTo(xPos, PLAYABLE_H + 10);
            ctx.lineTo(xPos + 16, PLAYABLE_H + 10);
            ctx.lineTo(xPos + 6, PLAYABLE_H + 26);
            ctx.lineTo(xPos - 10, PLAYABLE_H + 26);
            ctx.closePath();
            ctx.fill();
          }

          // 7. Particles
          s.particles.forEach((pt) => {
            const alpha = Math.max(0, pt.life / pt.maxLife);
            ctx.globalAlpha = alpha;
            ctx.fillStyle = pt.color;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
            ctx.fill();
          });
          ctx.globalAlpha = 1;

          // 8. Bird
          drawBird(ctx, BIRD_X, s.birdY, s.birdVy, s.wingPhase, s.sonarRingPhase);

          // 9. Floating "+1" score cues
          s.floatingTexts.forEach((ft) => {
            const alpha = Math.max(0, ft.life / ft.maxLife);
            ctx.globalAlpha = alpha;
            ctx.font = '700 18px "Outfit", sans-serif';
            ctx.fillStyle = '#0F766E';
            ctx.textAlign = 'center';
            ctx.fillText(ft.text, ft.x, ft.y);
          });
          ctx.globalAlpha = 1;

          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [distanceCmRef, normalizedAltitudeRef, onGameOver, onScoreChange, spawnPipe]);

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
      {/* Unobtrusive Top Arena Bar */}
      <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 text-sm">
          <span className="font-semibold text-slate-900">Flight Arena</span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span className="text-slate-600 tabular-nums">
            Score <strong className="font-mono text-slate-900">{score}</strong>
          </span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span className="text-slate-600 tabular-nums">
            Best <strong className="font-mono text-teal-700">{bestScore}</strong>
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {gameState === 'PLAYING' && (
            <button
              type="button"
              onClick={() => onGameStateChange('PAUSED')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 border border-slate-200 hover:border-slate-300 rounded-lg transition-colors whitespace-nowrap"
            >
              <Pause className="w-3.5 h-3.5" />
              Pause
            </button>
          )}
          {gameState === 'PAUSED' && (
            <button
              type="button"
              onClick={() => onGameStateChange('PLAYING')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-600 hover:bg-teal-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              Resume
            </button>
          )}
          {(gameState === 'PLAYING' || gameState === 'PAUSED') && (
            <button
              type="button"
              onClick={startGame}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 border border-slate-200 hover:border-slate-300 rounded-lg transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restart
            </button>
          )}
        </div>
      </div>

      {/* Main High-DPI Game Viewport */}
      <div
        className="relative w-full aspect-[760/520] bg-sky-100 select-none touch-none"
        onPointerMove={handleArenaPointerMove}
        onPointerDown={(e) => {
          if (sensorSource === 'VIRTUAL') {
            handleArenaPointerMove(e);
            if (gameState === 'PLAYING' && flightMode === 'FLAP') {
              triggerManualFlap();
            }
          }
        }}
      >
        <canvas ref={canvasRef} className="w-full h-full block" />

        {/* Live Large Score During Active Play */}
        {gameState === 'PLAYING' && (
          <div className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2">
            <span
              className="font-display text-5xl font-extrabold text-slate-900 tabular-nums drop-shadow-[0_2px_0_rgba(255,255,255,0.9)]"
              aria-live="polite"
            >
              {score}
            </span>
          </div>
        )}

        {/* TITLE MENU Overlay */}
        {gameState === 'TITLE_MENU' && (
          <div className="absolute inset-0 flex items-center justify-center p-6 bg-slate-900/15">
            <div className="bg-white/95 backdrop-blur-xs border border-slate-200 rounded-xl px-7 py-6 max-w-md w-full shadow-lg text-center">
              <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight text-balance">
                Navigate by Ultrasonic Distance
              </h1>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                {flightMode === 'ALTITUDE'
                  ? 'Raise and lower your hand over the sensor to guide the bird smoothly through every gap.'
                  : 'Wave your hand close to the sensor to trigger each upward flap against gravity.'}
              </p>
              <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-center gap-2 text-xs text-slate-500">
                <span>{DIFFICULTY_PRESETS[difficulty].label}</span>
                <span aria-hidden="true">·</span>
                <span>{flightMode === 'ALTITUDE' ? 'Altitude Lock' : 'Wave to Flap'}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {sensorSource === 'VIRTUAL'
                    ? 'Virtual Sensor'
                    : sensorSource === 'WEBCAM'
                      ? 'Webcam Hand'
                      : 'USB HC-SR04'}
                </span>
              </div>
              <div className="mt-5 flex items-center justify-center">
                <button
                  type="button"
                  onClick={startGame}
                  className="inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Start Game
                </button>
              </div>
            </div>
          </div>
        )}

        {/* PAUSED Overlay */}
        {gameState === 'PAUSED' && (
          <div className="absolute inset-0 flex items-center justify-center p-6 bg-slate-900/25">
            <div className="bg-white border border-slate-200 rounded-xl px-7 py-6 max-w-xs w-full shadow-lg text-center">
              <h2 className="font-display text-xl font-bold text-slate-900">Game Paused</h2>
              <p className="text-xs text-slate-500 mt-1">
                Press Space or Resume to continue flying.
              </p>
              <div className="mt-5 flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => onGameStateChange('PLAYING')}
                  className="px-4 py-2 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  Resume
                </button>
                <button
                  type="button"
                  onClick={startGame}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 border border-slate-200 hover:border-slate-300 rounded-lg transition-colors whitespace-nowrap"
                >
                  Restart
                </button>
              </div>
            </div>
          </div>
        )}

        {/* GAME OVER Overlay */}
        {gameState === 'GAME_OVER' && (
          <div className="absolute inset-0 flex items-center justify-center p-6 bg-slate-900/25">
            <div className="bg-white border border-slate-200 rounded-xl px-7 py-6 max-w-sm w-full shadow-lg text-center">
              <div className="text-xs font-medium text-rose-600">
                {isNewBest && score > 0 ? 'New Personal Best' : 'Obstacle Hit'}
              </div>
              <h2 className="font-display text-2xl font-bold text-slate-900 mt-0.5">
                Flight Complete
              </h2>

              <div className="mt-5 py-4 border-y border-slate-100 grid grid-cols-3 gap-2">
                <div>
                  <div className="text-[11px] text-slate-500">Score</div>
                  <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-0.5">
                    {score}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Best</div>
                  <div className="font-mono text-2xl font-bold text-teal-700 tabular-nums mt-0.5">
                    {bestScore}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Avg Hand</div>
                  <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-0.5">
                    {lastRunAvgCm.toFixed(0)}
                    <span className="text-xs font-normal text-slate-500 ml-0.5">cm</span>
                  </div>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={startGame}
                  className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-4 h-4" />
                  Play Again
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Keyboard & Control Hint Strip */}
      <div className="px-5 py-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>
          {sensorSource === 'VIRTUAL'
            ? 'Move cursor vertically anywhere over the arena or sensor rig · Arrow Up/Down keys supported'
            : sensorSource === 'WEBCAM'
              ? 'Hold hand clearly in camera view · Recalibrate if room lighting shifts'
              : 'Streaming HC-SR04 centimeter readings over USB Serial'}
        </span>
        <span className="font-mono text-slate-400">Space: Start / Pause: P</span>
      </div>
    </div>
  );
};
