import React from 'react';

interface PixelMatrixProps {
  seed: string;
  progress: number;
  completed?: boolean;
  label: string;
}

const MATRIX_COLS = 6;
const MATRIX_ROWS = 6;
const COLUMN_PROFILES = [
  [2, 4, 3, 5, 2, 4],
  [3, 2, 5, 3, 4, 3],
  [2, 3, 2, 4, 5, 3],
];

/** Monochrome 6x6 vertical pixel-matrix progress grid shared across worker surfaces. */
export const PixelMatrix: React.FC<PixelMatrixProps> = ({
  seed,
  progress,
  completed = false,
  label,
}) => {
  const profileIdx =
    seed.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0) % COLUMN_PROFILES.length;
  const colHeights = COLUMN_PROFILES[profileIdx];
  const progressRatio = Math.max(0, Math.min(1, progress / 100));
  const activeCols = Math.ceil(progressRatio * MATRIX_COLS);

  return (
    <div
      className="ex-pixel-matrix"
      role="progressbar"
      aria-valuenow={progress}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={`${label} progress ${progress}%`}
      title={`${progress}%`}
    >
      {Array.from({ length: MATRIX_COLS }).map((_, colIdx) => {
        const targetH = colHeights[colIdx];
        const isColReached = colIdx < activeCols;
        const filledRows = isColReached
          ? completed
            ? targetH
            : Math.max(1, Math.round(targetH * progressRatio))
          : 0;

        return (
          <div
            key={colIdx}
            className="ex-pixel-col"
            style={{ '--col-idx': colIdx } as React.CSSProperties}
          >
            {Array.from({ length: MATRIX_ROWS }).map((__, rowIdx) => {
              const rowFromBottom = MATRIX_ROWS - 1 - rowIdx;
              const isActive = rowFromBottom < filledRows;
              const isGhostBar = !isActive && rowFromBottom < targetH;
              return (
                <span
                  key={rowIdx}
                  className={`ex-pixel-cell ${
                    isActive ? 'is-on' : isGhostBar ? 'is-ghost' : ''
                  }`}
                />
              );
            })}
          </div>
        );
      })}
    </div>
  );
};
