import React, { useEffect, useRef } from 'react';
import { WORLD_MAP_BINARY, WORLD_MAP_COLS, WORLD_MAP_ROWS } from './worldMapData';

interface LandCell {
  col: number;
  row: number;
}

interface ActivePulse {
  cellIndex: number;
  age: number;
  life: number;
  maxAlpha: number;
}

// Parse binary 0/1 Natural Earth Mercator matrix once (0 = blank ocean, 1 = land dot)
const LAND_CELLS: LandCell[] = [];
for (let r = 0; r < WORLD_MAP_ROWS; r++) {
  const rowStr = WORLD_MAP_BINARY[r];
  for (let c = 0; c < WORLD_MAP_COLS; c++) {
    if (rowStr[c] === '1') {
      LAND_CELLS.push({ col: c, row: r });
    }
  }
}

/**
 * Pure Canvas 2D circular dot-matrix world map background
 * generated from Natural Earth public-domain coastlines (Mercator projection).
 * Binary logic: 0 = empty ocean, 1 = land dot / pulsing active node.
 * Strictly monochrome (white/silver on dark charcoal, deep charcoal on light stone).
 */
export const PixelWorldMapCanvas: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let width = 0;
    let height = 0;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const activePulses: ActivePulse[] = [];
    const maxPulses = 56;

    const spawnPulse = () => {
      if (LAND_CELLS.length === 0) return;
      const idx = Math.floor(Math.random() * LAND_CELLS.length);
      activePulses.push({
        cellIndex: idx,
        age: 0,
        life: 95 + Math.random() * 140,
        maxAlpha: 0.6 + Math.random() * 0.36,
      });
    };

    for (let i = 0; i < 40; i++) {
      spawnPulse();
      activePulses[i].age = Math.random() * activePulses[i].life;
    }

    const resize = () => {
      // Size canvas to the full viewport (not the animating sidebar parent)
      // so toggling the sidebar never resets canvas.width/height or flashes blank.
      const nextW = Math.max(1, window.innerWidth);
      const nextH = Math.max(1, window.innerHeight);
      const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
      if (nextW === width && nextH === height && nextDpr === dpr) return;
      width = nextW;
      height = nextH;
      dpr = nextDpr;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawCurrent(performance.now());
    };

    const isLightMode = () => document.documentElement.getAttribute('data-theme') === 'light';

    let rafId = 0;
    let lastSpawn = 0;

    const drawCurrent = (now: number) => {
      const light = isLightMode();

      if (!reducedMotion) {
        for (const p of activePulses) {
          p.age += 1;
        }
        for (let i = activePulses.length - 1; i >= 0; i--) {
          if (activePulses[i].age >= activePulses[i].life) {
            activePulses.splice(i, 1);
          }
        }
        if (activePulses.length < maxPulses && now - lastSpawn > 85) {
          spawnPulse();
          lastSpawn = now;
        }
      }

      ctx.clearRect(0, 0, width, height);

      const cell = Math.max(3.5, Math.min((width - 72) / WORLD_MAP_COLS, (height - 64) / WORLD_MAP_ROWS) * 0.96);
      const mapW = cell * WORLD_MAP_COLS;
      const mapH = cell * WORLD_MAP_ROWS;
      const offsetX = (width - mapW) * 0.5;
      const offsetY = (height - mapH) * 0.5;

      // Crisp, tight circular dots matching the reference dot-matrix style
      const dotRadius = Math.max(1.05, cell * 0.31);

      // Static land dots (1s) — 0s stay blank
      ctx.fillStyle = light ? 'rgba(0, 0, 0, 0.13)' : 'rgba(255, 255, 255, 0.11)';
      ctx.beginPath();
      for (let i = 0; i < LAND_CELLS.length; i++) {
        const lc = LAND_CELLS[i];
        const cx = offsetX + (lc.col + 0.5) * cell;
        const cy = offsetY + (lc.row + 0.5) * cell;
        ctx.moveTo(cx + dotRadius, cy);
        ctx.arc(cx, cy, dotRadius, 0, Math.PI * 2);
      }
      ctx.fill();

      // Active pulsing blocks (1s glowing in crisp monochrome white/silver or deep charcoal)
      for (const p of activePulses) {
        const lc = LAND_CELLS[p.cellIndex];
        const t = p.age / p.life;
        const env = Math.sin(t * Math.PI);
        const alpha = env * p.maxAlpha;
        if (alpha < 0.04) continue;

        const cx = offsetX + (lc.col + 0.5) * cell;
        const cy = offsetY + (lc.row + 0.5) * cell;
        const r = dotRadius * (1 + env * 0.18);

        ctx.fillStyle = light
          ? `rgba(18, 20, 26, ${(alpha * 0.85).toFixed(3)})`
          : `rgba(244, 246, 250, ${(alpha * 0.88).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const renderFrame = (now: number) => {
      drawCurrent(now);
      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    resize();
    window.addEventListener('resize', resize, { passive: true });
    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return <canvas ref={canvasRef} className="zen-world-map-canvas" aria-hidden="true" />;
};

export default PixelWorldMapCanvas;
