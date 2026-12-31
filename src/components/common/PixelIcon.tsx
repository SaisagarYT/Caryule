import React from 'react';
import './PixelIcon.css';

export type PixelIconName = 'globe' | 'split' | 'user' | 'sun' | 'moon' | 'chat' | 'spark';

interface PixelIconProps {
  name: PixelIconName;
  size?: number;
  active?: boolean;
  className?: string;
}

/**
 * 11x11 crisp, airy monochrome micro-pixel bitmaps (refined SaaS quality).
 * '.' = empty, '1' = solid pixel, 'a' = continuously looping accent pixel (hover/active).
 */
const GRIDS: Record<PixelIconName, string[]> = {
  user: [
    '....111....',
    '...1.a.1...',
    '...1...1...',
    '...1...1...',
    '....111....',
    '...........',
    '..1111111..',
    '.1...a...1.',
    '1.........1',
    '1.........1',
    '.111111111.',
  ],
  spark: [
    '.....a.....',
    '.....1.....',
    '.....1.....',
    '....111....',
    '...11a11...',
    'a111111111a',
    '...11a11...',
    '....111....',
    '.....1.....',
    '.....1.....',
    '.....a.....',
  ],
  chat: [
    '.111111111.',
    '1.........1',
    '1..a.a.a..1',
    '1.........1',
    '1.........1',
    '1.........1',
    '.111111111.',
    '...11......',
    '..1........',
    '...........',
    '...........',
  ],
  globe: [
    '...11111...',
    '..1..a..1..',
    '.1..1.1..1.',
    '1..1...1..1',
    '1.a11111a.1',
    '11111111111',
    '1.a11111a.1',
    '1..1...1..1',
    '.1..1.1..1.',
    '..1..a..1..',
    '...11111...',
  ],
  split: [
    '11111.11111',
    '1...1.1...1',
    '1.a.1.1...1',
    '1...1.1.a.1',
    '1...1.1...1',
    '1.a.1.1...1',
    '1...1.1.a.1',
    '1...1.1...1',
    '1...1.1...1',
    '1...1.1...1',
    '11111.11111',
  ],
  sun: [
    '.....a.....',
    '.a...1...a.',
    '....111....',
    '...1...1...',
    '..1..a..1..',
    'a11..1..11a',
    '..1..a..1..',
    '...1...1...',
    '....111....',
    '.a...1...a.',
    '.....a.....',
  ],
  moon: [
    '....1111...',
    '...111.....',
    '..111...a..',
    '..11.......',
    '.111.......',
    '.111.......',
    '..111......',
    '..1111...1.',
    '...111111..',
    '....1111...',
    '...........',
  ],
};

export const PixelIcon: React.FC<PixelIconProps> = ({
  name,
  size = 19,
  active = false,
  className = '',
}) => {
  const rows = GRIDS[name];
  const dim = rows.length;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${dim} ${dim}`}
      shapeRendering="geometricPrecision"
      className={`pixel-icon ${active ? 'is-active' : ''} ${className}`.trim()}
      aria-hidden="true"
    >
      {rows.map((row, y) =>
        row.split('').map((cell, x) => {
          if (cell === '.') return null;
          const isAnimated = cell === 'a';
          const delay = ((x * 2 + y * 3) % 11) * 0.12;
          return (
            <rect
              key={`${x}-${y}`}
              x={x + 0.11}
              y={y + 0.11}
              width={0.78}
              height={0.78}
              rx={0.2}
              fill="currentColor"
              className={isAnimated ? 'pixel-icon-cell is-accent' : 'pixel-icon-cell'}
              style={isAnimated ? { animationDelay: `${delay.toFixed(2)}s` } : undefined}
            />
          );
        })
      )}
    </svg>
  );
};

export default PixelIcon;
