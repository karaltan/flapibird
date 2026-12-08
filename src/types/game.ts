export type GameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export type SensorSource = 'VIRTUAL' | 'WEBCAM' | 'SERIAL';

export type FlightMode = 'ALTITUDE' | 'FLAP';

export type Difficulty = 'EASY' | 'NORMAL' | 'HARD';

export type ActiveTab = 'PLAY' | 'HARDWARE' | 'LEADERBOARD';

export interface DifficultyConfig {
  label: string;
  pipeSpeed: number; // px per second
  pipeGap: number; // vertical gap in px
  pipeInterval: number; // horizontal distance between pipes in px
  gravity: number; // px/s^2 for FLAP mode
  flapImpulse: number; // px/s for FLAP mode
  altitudeResponsiveness: number; // spring stiffness for ALTITUDE mode
}

export const DIFFICULTY_PRESETS: Record<Difficulty, DifficultyConfig> = {
  EASY: {
    label: 'Relaxed',
    pipeSpeed: 155,
    pipeGap: 166,
    pipeInterval: 295,
    gravity: 960,
    flapImpulse: -355,
    altitudeResponsiveness: 10.5,
  },
  NORMAL: {
    label: 'Standard',
    pipeSpeed: 195,
    pipeGap: 142,
    pipeInterval: 268,
    gravity: 1120,
    flapImpulse: -385,
    altitudeResponsiveness: 12.5,
  },
  HARD: {
    label: 'Precision',
    pipeSpeed: 240,
    pipeGap: 122,
    pipeInterval: 245,
    gravity: 1260,
    flapImpulse: -410,
    altitudeResponsiveness: 15.0,
  },
};

export interface SensorSettings {
  minCm: number;
  maxCm: number;
  smoothing: number; // 0.05 (very smooth) to 0.9 (raw/fast)
  invertAxis: boolean;
  simulateJitter: boolean;
  flapThresholdCm: number; // trigger distance in FLAP mode
}

export interface RunRecord {
  id: string;
  score: number;
  difficulty: Difficulty;
  flightMode: FlightMode;
  sensorSource: SensorSource;
  avgDistanceCm: number;
  playedAt: string;
}

export const DEFAULT_SENSOR_SETTINGS: SensorSettings = {
  minCm: 5,
  maxCm: 40,
  smoothing: 0.28,
  invertAxis: false,
  simulateJitter: false,
  flapThresholdCm: 16,
};
