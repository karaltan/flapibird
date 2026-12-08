import { Difficulty, RunRecord, SensorSettings, DEFAULT_SENSOR_SETTINGS } from '../types/game';

const RUNS_KEY = 'sonarflap_runs_v1';
const BEST_KEY = 'sonarflap_best_v1';
const SETTINGS_KEY = 'sonarflap_settings_v1';

export type BestScores = Record<Difficulty, number>;

const DEFAULT_BEST: BestScores = {
  EASY: 0,
  NORMAL: 0,
  HARD: 0,
};

export function loadBestScores(): BestScores {
  try {
    const raw = localStorage.getItem(BEST_KEY);
    if (!raw) return { ...DEFAULT_BEST };
    const parsed = JSON.parse(raw) as Partial<BestScores>;
    return {
      EASY: typeof parsed.EASY === 'number' ? parsed.EASY : 0,
      NORMAL: typeof parsed.NORMAL === 'number' ? parsed.NORMAL : 0,
      HARD: typeof parsed.HARD === 'number' ? parsed.HARD : 0,
    };
  } catch {
    return { ...DEFAULT_BEST };
  }
}

export function saveBestScore(difficulty: Difficulty, score: number): BestScores {
  const current = loadBestScores();
  if (score > current[difficulty]) {
    current[difficulty] = score;
    try {
      localStorage.setItem(BEST_KEY, JSON.stringify(current));
    } catch {
      // Ignore storage quota errors
    }
  }
  return current;
}

export function loadRunHistory(): RunRecord[] {
  try {
    const raw = localStorage.getItem(RUNS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 25) : [];
  } catch {
    return [];
  }
}

export function appendRunRecord(record: RunRecord): RunRecord[] {
  const existing = loadRunHistory();
  const updated = [record, ...existing].slice(0, 25);
  try {
    localStorage.setItem(RUNS_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors
  }
  return updated;
}

export function clearRunHistory(): void {
  try {
    localStorage.removeItem(RUNS_KEY);
    localStorage.removeItem(BEST_KEY);
  } catch {
    // Ignore
  }
}

export function loadSensorSettings(): SensorSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SENSOR_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<SensorSettings>;
    return {
      ...DEFAULT_SENSOR_SETTINGS,
      ...parsed,
    };
  } catch {
    return { ...DEFAULT_SENSOR_SETTINGS };
  }
}

export function saveSensorSettings(settings: SensorSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore
  }
}
