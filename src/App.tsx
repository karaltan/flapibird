import { useCallback, useEffect, useState } from 'react';
import { SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import {
  ActiveTab,
  DIFFICULTY_PRESETS,
  Difficulty,
  FlightMode,
  GameState,
  RunRecord,
  SensorSettings,
  SensorSource,
} from './types/game';
import { useUltrasonicSensor } from './hooks/useUltrasonicSensor';
import { GameCanvas } from './components/GameCanvas';
import { UltrasonicBench } from './components/UltrasonicBench';
import { HardwareSetupView } from './components/HardwareSetupView';
import { BestRunsView } from './components/BestRunsView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { soundEngine } from './utils/sound';
import {
  BestScores,
  appendRunRecord,
  clearRunHistory,
  loadBestScores,
  loadRunHistory,
  loadSensorSettings,
  saveBestScore,
  saveSensorSettings,
} from './utils/storage';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('PLAY');
  const [gameState, setGameState] = useState<GameState>('TITLE_MENU');
  const [sensorSource, setSensorSource] = useState<SensorSource>('VIRTUAL');
  const [flightMode, setFlightMode] = useState<FlightMode>('ALTITUDE');
  const [difficulty, setDifficulty] = useState<Difficulty>('NORMAL');
  const [sensorSettings, setSensorSettings] = useState<SensorSettings>(() => loadSensorSettings());
  const [showCalibration, setShowCalibration] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(false);

  const [score, setScore] = useState<number>(0);
  const [bestScores, setBestScores] = useState<BestScores>(() => loadBestScores());
  const [runHistory, setRunHistory] = useState<RunRecord[]>(() => loadRunHistory());
  const [isNewBest, setIsNewBest] = useState<boolean>(false);
  const [lastRunAvgCm, setLastRunAvgCm] = useState<number>(22.5);

  const sensor = useUltrasonicSensor(sensorSource, sensorSettings, (nextSrc) => {
    setSensorSource(nextSrc);
  });

  // Persist sensor calibration settings
  const updateSensorSettings = useCallback((patch: Partial<SensorSettings>) => {
    setSensorSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSensorSettings(next);
      return next;
    });
  }, []);

  // Sync audio mute state
  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      return next;
    });
  }, []);

  // Smooth keyboard hand elevation control (ArrowUp/Down or W/S) for Virtual Sensor
  useEffect(() => {
    const keys = { up: false, down: false };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        keys.up = true;
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        keys.down = true;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ArrowUp' || e.code === 'KeyW') keys.up = false;
      if (e.code === 'ArrowDown' || e.code === 'KeyS') keys.down = false;
    };

    let rafId = 0;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (sensorSource === 'VIRTUAL') {
        const speedCmPerSec = 34;
        if (keys.up) sensor.nudgeVirtualDistanceCm(speedCmPerSec * dt);
        if (keys.down) sensor.nudgeVirtualDistanceCm(-speedCmPerSec * dt);
      }
      rafId = requestAnimationFrame(step);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    rafId = requestAnimationFrame(step);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      cancelAnimationFrame(rafId);
    };
  }, [sensor, sensorSource]);

  const handleGameOver = useCallback(
    (finalScore: number, avgDistanceCm: number) => {
      setScore(finalScore);
      setLastRunAvgCm(avgDistanceCm);
      setGameState('GAME_OVER');

      const prevBest = bestScores[difficulty];
      const beatBest = finalScore > prevBest;
      setIsNewBest(beatBest);

      const updatedBest = saveBestScore(difficulty, finalScore);
      setBestScores(updatedBest);

      const record: RunRecord = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        score: finalScore,
        difficulty,
        flightMode,
        sensorSource,
        avgDistanceCm,
        playedAt: new Date().toISOString(),
      };
      setRunHistory(appendRunRecord(record));
    },
    [bestScores, difficulty, flightMode, sensorSource]
  );

  const handleClearHistory = useCallback(() => {
    clearRunHistory();
    setRunHistory([]);
    setBestScores({ EASY: 0, NORMAL: 0, HARD: 0 });
  }, []);

  const handleHeaderHardwareAction = () => {
    if (sensor.serialStatus === 'CONNECTED') {
      setActiveTab('HARDWARE');
    } else if (activeTab === 'HARDWARE') {
      sensor.connectSerial();
    } else {
      setActiveTab('HARDWARE');
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F5F7] text-slate-900">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-slate-200">
        <div className="max-w-[1360px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('PLAY')}
            className="font-display text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            SonarFlap
          </button>

          {/* Zone 2: Clean Single-Line Navigation Links */}
          <nav className="flex items-center gap-6 text-sm font-medium">
            {(
              [
                { id: 'PLAY', label: 'Play Arena' },
                { id: 'HARDWARE', label: 'Hardware Setup' },
                { id: 'LEADERBOARD', label: 'Best Runs' },
              ] as const
            ).map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id !== 'PLAY' && gameState === 'PLAYING') {
                      setGameState('PAUSED');
                    }
                    setActiveTab(item.id);
                  }}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    active
                      ? 'text-slate-900 border-teal-600'
                      : 'text-slate-500 border-transparent hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={handleHeaderHardwareAction}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {sensor.serialStatus === 'CONNECTED' ? 'USB Sensor Ready' : 'Connect USB Sensor'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-6">
        {activeTab === 'PLAY' && (
          <div className="space-y-5">
            {/* Workspace Control Strip (Below Header) */}
            <section
              aria-label="Flight and sensor controls"
              className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-4"
            >
              <div className="flex flex-wrap items-center gap-5">
                {/* Sensor Source Selector */}
                <div className="flex items-center gap-2.5">
                  <span className="text-xs font-medium text-slate-500 whitespace-nowrap">
                    Sensor
                  </span>
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    {(
                      [
                        { id: 'VIRTUAL', label: 'Virtual Sonar' },
                        { id: 'WEBCAM', label: 'Webcam Hand' },
                        { id: 'SERIAL', label: 'USB HC-SR04' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSensorSource(opt.id)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          sensorSource === opt.id
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Flight Control Mode Selector */}
                <div className="flex items-center gap-2.5">
                  <span className="text-xs font-medium text-slate-500 whitespace-nowrap">
                    Control
                  </span>
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    {(
                      [
                        { id: 'ALTITUDE', label: 'Altitude Lock' },
                        { id: 'FLAP', label: 'Wave to Flap' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setFlightMode(opt.id);
                          if (gameState === 'PLAYING') {
                            setGameState('TITLE_MENU');
                          }
                        }}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          flightMode === opt.id
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Difficulty Selector */}
                <div className="flex items-center gap-2.5">
                  <span className="text-xs font-medium text-slate-500 whitespace-nowrap">
                    Difficulty
                  </span>
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    {(['EASY', 'NORMAL', 'HARD'] as const).map((diff) => (
                      <button
                        key={diff}
                        type="button"
                        onClick={() => {
                          setDifficulty(diff);
                          if (gameState === 'PLAYING') {
                            setGameState('TITLE_MENU');
                          }
                        }}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          difficulty === diff
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {DIFFICULTY_PRESETS[diff].label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Right Utility Controls: Install, Tune & Mute */}
              <div className="flex items-center gap-2 shrink-0">
                <PWAInstallButton />
                <button
                  type="button"
                  onClick={() => setShowCalibration((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                    showCalibration
                      ? 'border-teal-600 text-teal-800 bg-teal-50/70'
                      : 'border-slate-200 text-slate-700 hover:border-slate-300 hover:text-slate-900'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  Tune Sensor
                </button>
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 border border-slate-200 hover:border-slate-300 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                  {muted ? 'Muted' : 'Sound'}
                </button>
              </div>
            </section>

            {/* Expandable Ultrasonic Sensor Calibration Drawer */}
            {showCalibration && (
              <section
                aria-label="Sensor calibration"
                className="bg-white border border-slate-200 rounded-xl px-5 py-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 items-center"
              >
                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <label htmlFor="smoothing-slider" className="font-medium text-slate-700">
                      Signal Response
                    </label>
                    <span className="font-mono text-slate-500 tabular-nums">
                      {Math.round(sensorSettings.smoothing * 100)}%
                    </span>
                  </div>
                  <input
                    id="smoothing-slider"
                    type="range"
                    min={0.08}
                    max={0.75}
                    step={0.02}
                    value={sensorSettings.smoothing}
                    onChange={(e) =>
                      updateSensorSettings({ smoothing: parseFloat(e.target.value) })
                    }
                    className="w-full sonar-slider"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <label htmlFor="max-cm-slider" className="font-medium text-slate-700">
                      Upper Range Ceiling
                    </label>
                    <span className="font-mono text-slate-500 tabular-nums">
                      {sensorSettings.maxCm} cm
                    </span>
                  </div>
                  <input
                    id="max-cm-slider"
                    type="range"
                    min={24}
                    max={45}
                    step={1}
                    value={sensorSettings.maxCm}
                    onChange={(e) => updateSensorSettings({ maxCm: parseInt(e.target.value, 10) })}
                    className="w-full sonar-slider"
                  />
                </div>

                {flightMode === 'FLAP' ? (
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <label htmlFor="flap-cm-slider" className="font-medium text-slate-700">
                        Flap Trigger Distance
                      </label>
                      <span className="font-mono text-slate-500 tabular-nums">
                        {sensorSettings.flapThresholdCm} cm
                      </span>
                    </div>
                    <input
                      id="flap-cm-slider"
                      type="range"
                      min={8}
                      max={28}
                      step={1}
                      value={sensorSettings.flapThresholdCm}
                      onChange={(e) =>
                        updateSensorSettings({ flapThresholdCm: parseInt(e.target.value, 10) })
                      }
                      className="w-full sonar-slider"
                    />
                  </div>
                ) : (
                  <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={sensorSettings.invertAxis}
                      onChange={(e) => updateSensorSettings({ invertAxis: e.target.checked })}
                      className="w-4 h-4 accent-teal-600 rounded"
                    />
                    <span>Invert axis (closer hand flies higher)</span>
                  </label>
                )}

                <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={sensorSettings.simulateJitter}
                    onChange={(e) => updateSensorSettings({ simulateJitter: e.target.checked })}
                    className="w-4 h-4 accent-teal-600 rounded"
                  />
                  <span>Simulate realistic HC-SR04 echo noise</span>
                </label>
              </section>
            )}

            {/* Primary Two-Column Workbench: Game Canvas (8 cols) + Ultrasonic Rig (4 cols) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <div className="lg:col-span-8 flex flex-col">
                <GameCanvas
                  gameState={gameState}
                  onGameStateChange={setGameState}
                  difficulty={difficulty}
                  flightMode={flightMode}
                  sensorSource={sensorSource}
                  sensorSettings={sensorSettings}
                  distanceCmRef={sensor.distanceCmRef}
                  normalizedAltitudeRef={sensor.normalizedAltitudeRef}
                  onSetVirtualDistanceCm={sensor.setVirtualDistanceCm}
                  score={score}
                  bestScore={bestScores[difficulty]}
                  isNewBest={isNewBest}
                  lastRunAvgCm={lastRunAvgCm}
                  onScoreChange={setScore}
                  onGameOver={handleGameOver}
                />
              </div>

              <div className="lg:col-span-4 flex flex-col">
                <UltrasonicBench
                  source={sensorSource}
                  flightMode={flightMode}
                  settings={sensorSettings}
                  distanceCmRef={sensor.distanceCmRef}
                  displayMetrics={sensor.displayMetrics}
                  onSetVirtualDistanceCm={sensor.setVirtualDistanceCm}
                  webcamStatus={sensor.webcamStatus}
                  webcamError={sensor.webcamError}
                  webcamVideoRef={sensor.webcamVideoRef}
                  webcamCentroidRef={sensor.webcamCentroidRef}
                  webcamTrackingMode={sensor.webcamTrackingMode}
                  onWebcamTrackingModeChange={sensor.setWebcamTrackingMode}
                  onCalibrateWebcam={sensor.calibrateWebcamBackground}
                  onRetryWebcam={sensor.startWebcam}
                  serialStatus={sensor.serialStatus}
                  serialError={sensor.serialError}
                  onConnectSerial={() => sensor.connectSerial()}
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === 'HARDWARE' && (
          <HardwareSetupView
            serialStatus={sensor.serialStatus}
            serialError={sensor.serialError}
            serialBaudRate={sensor.serialBaudRate}
            lastSerialLine={sensor.lastSerialLine}
            onBaudRateChange={sensor.setSerialBaudRate}
            onConnectSerial={() => sensor.connectSerial()}
            onDisconnectSerial={sensor.disconnectSerial}
            onReturnToPlay={() => setActiveTab('PLAY')}
          />
        )}

        {activeTab === 'LEADERBOARD' && (
          <BestRunsView
            bestScores={bestScores}
            runs={runHistory}
            onClearHistory={handleClearHistory}
            onReturnToPlay={() => setActiveTab('PLAY')}
          />
        )}
      </main>
      <OfflineIndicator />
    </div>
  );
}
