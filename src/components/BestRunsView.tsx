import React from 'react';
import { Trash2 } from 'lucide-react';
import { DIFFICULTY_PRESETS, Difficulty, RunRecord } from '../types/game';
import { BestScores } from '../utils/storage';

interface BestRunsViewProps {
  bestScores: BestScores;
  runs: RunRecord[];
  onClearHistory: () => void;
  onReturnToPlay: () => void;
}

const SOURCE_LABELS = {
  VIRTUAL: 'Virtual Sensor',
  WEBCAM: 'Webcam Hand',
  SERIAL: 'USB HC-SR04',
};

const MODE_LABELS = {
  ALTITUDE: 'Altitude Lock',
  FLAP: 'Wave to Flap',
};

export const BestRunsView: React.FC<BestRunsViewProps> = ({
  bestScores,
  runs,
  onClearHistory,
  onReturnToPlay,
}) => {
  const difficulties: Difficulty[] = ['EASY', 'NORMAL', 'HARD'];

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Personal Best Summary Row */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
              Best Flights & Local History
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Saved locally in your browser across difficulties and sensor control modes.
            </p>
          </div>
          <div className="flex items-center gap-3">
            {runs.length > 0 && (
              <button
                type="button"
                onClick={onClearHistory}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-rose-700 border border-slate-200 hover:border-rose-200 rounded-lg transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear History
              </button>
            )}
            <button
              type="button"
              onClick={onReturnToPlay}
              className="px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg transition-colors whitespace-nowrap"
            >
              Back to Arena
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-5">
          {difficulties.map((diff) => (
            <div key={diff} className="space-y-1">
              <div className="text-xs font-medium text-slate-500">
                {DIFFICULTY_PRESETS[diff].label} Best
              </div>
              <div className="font-mono text-3xl font-bold text-slate-900 tabular-nums">
                {bestScores[diff]}
              </div>
              <div className="text-xs text-slate-500 tabular-nums">
                Gap {DIFFICULTY_PRESETS[diff].pipeGap}px · Speed {DIFFICULTY_PRESETS[diff].pipeSpeed}px/s
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Recent Runs Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-slate-900">Recent Flights</h2>
          <span className="text-xs text-slate-500 tabular-nums">{runs.length} recorded</span>
        </div>

        {runs.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm text-slate-600">No completed flights yet.</p>
            <p className="text-xs text-slate-500 mt-1">
              Finish a run in the Flight Arena to record your score and average hand distance.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-6">Score</th>
                  <th className="py-3 px-4">Control Mode</th>
                  <th className="py-3 px-4">Sensor Input</th>
                  <th className="py-3 px-4">Difficulty</th>
                  <th className="py-3 px-4">Avg Hand</th>
                  <th className="py-3 px-6 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {runs.map((run) => (
                  <tr key={run.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-6 font-mono font-semibold text-slate-900 tabular-nums">
                      {run.score}
                    </td>
                    <td className="py-3 px-4 text-slate-700">{MODE_LABELS[run.flightMode]}</td>
                    <td className="py-3 px-4 text-slate-600">{SOURCE_LABELS[run.sensorSource]}</td>
                    <td className="py-3 px-4 text-slate-600">
                      {DIFFICULTY_PRESETS[run.difficulty].label}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-teal-700 tabular-nums">
                      {run.avgDistanceCm.toFixed(1)} cm
                    </td>
                    <td className="py-3 px-6 text-right text-xs text-slate-500 tabular-nums">
                      {new Date(run.playedAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
