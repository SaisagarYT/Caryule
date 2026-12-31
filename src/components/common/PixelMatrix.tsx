import React from 'react';
import type { TaskPhase } from '../../types/agent';

interface PixelMatrixProps {
  seed: string;
  progress: number;
  completed?: boolean;
  phase?: TaskPhase;
  label: string;
}

const MATRIX_COLS = 6;
const MATRIX_ROWS = 6;

/** Centered 6x6 monochrome pixel symbols for non-running states. */
const SYMBOL_CHECK = new Set<string>(['0,3', '1,4', '2,3', '3,2', '4,1', '5,0']);
const SYMBOL_PAUSE = new Set<string>([
  '1,1', '1,2', '1,3', '1,4',
  '4,1', '4,2', '4,3', '4,4',
]);
const SYMBOL_STOP = new Set<string>([
  '1,1', '4,1',
  '2,2', '3,2',
  '2,3', '3,3',
  '1,4', '4,4',
]);
const SYMBOL_WAIT = new Set<string>([
  '1,1', '2,1', '3,1', '4,1',
  '2,2', '3,2',
  '2,3', '3,3',
  '1,4', '2,4', '3,4', '4,4',
]);

/** Distinct equalizer animation presets per column so bars bounce organically. */
const EQ_PATTERNS = [
  { duration: '0.78s', delay: '0ms', name: 'ex-eq-a' },
  { duration: '0.62s', delay: '140ms', name: 'ex-eq-b' },
  { duration: '0.86s', delay: '60ms', name: 'ex-eq-c' },
  { duration: '0.68s', delay: '210ms', name: 'ex-eq-a' },
  { duration: '0.82s', delay: '95ms', name: 'ex-eq-b' },
  { duration: '0.74s', delay: '175ms', name: 'ex-eq-c' },
];

/**
 * Monochrome 6x6 PixelMatrix:
 * - Active / Processing: retro bouncing equalizer bars (up & down randomly per column).
 * - Completed: pixel checkmark.
 * - Paused: pixel pause bars.
 * - Waiting / HITL: pixel hourglass.
 * - Stopped / Failed: pixel X.
 */
export const PixelMatrix: React.FC<PixelMatrixProps> = ({
  seed,
  progress,
  completed = false,
  phase,
  label,
}) => {
  const isDone = completed || phase === 'completed' || progress >= 100;
  const isPaused = !isDone && phase === 'paused';
  const isWaiting = !isDone && (phase === 'waiting_hitl' || (!isPaused && progress === 0 && phase !== 'planner' && phase !== 'browser' && phase !== 'critique' && phase !== 'recovery'));
  const isStopped = !isDone && (phase === 'failed' || phase === 'cancelled');
  const isActive = !isDone && !isPaused && !isWaiting && !isStopped;

  const activeSymbol = isDone
    ? SYMBOL_CHECK
    : isPaused
    ? SYMBOL_PAUSE
    : isStopped
    ? SYMBOL_STOP
    : isWaiting
    ? SYMBOL_WAIT
    : null;

  const seedOffset = seed.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const modeClass = isDone
    ? 'is-done'
    : isPaused
    ? 'is-paused'
    : isStopped
    ? 'is-stopped'
    : isWaiting
    ? 'is-waiting'
    : 'is-eq';

  return (
    <div
      className={`ex-pixel-matrix ${modeClass}`}
      role="progressbar"
      aria-valuenow={progress}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={`${label} progress ${progress}%`}
      title={
        isDone
          ? 'Done'
          : isPaused
          ? 'Paused'
          : isStopped
          ? 'Stopped'
          : isWaiting
          ? 'Waiting'
          : `${progress}%`
      }
    >
      {Array.from({ length: MATRIX_COLS }).map((_, colIdx) => {
        const pattern = EQ_PATTERNS[(colIdx + seedOffset) % EQ_PATTERNS.length];
        return (
          <div
            key={colIdx}
            className={`ex-pixel-col ${isActive ? 'is-eq-col' : ''}`}
            style={
              isActive
                ? ({
                    '--eq-duration': pattern.duration,
                    '--eq-delay': pattern.delay,
                    '--col-idx': colIdx,
                  } as React.CSSProperties)
                : ({ '--col-idx': colIdx } as React.CSSProperties)
            }
          >
            {Array.from({ length: MATRIX_ROWS }).map((__, rowIdx) => {
              const rowFromBottom = MATRIX_ROWS - 1 - rowIdx;
              const isSymbolOn = activeSymbol ? activeSymbol.has(`${colIdx},${rowIdx}`) : false;
              const isEqLit = isActive;
              return (
                <span
                  key={rowIdx}
                  className={`ex-pixel-cell ${
                    isSymbolOn ? 'is-on' : isEqLit ? `is-eq-cell ${pattern.name}` : 'is-ghost'
                  }`}
                  style={{ '--row-idx': rowIdx, '--row-bottom': rowFromBottom } as React.CSSProperties}
                />
              );
            })}
          </div>
        );
      })}
    </div>
  );
};
