import React, { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import type { SubTask } from '../../types/agent';

interface Point {
  x: number;
  y: number;
}

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
  cx: number;
}

interface FlowEdge {
  key: string;
  d: string;
  active: boolean;
  running: boolean;
  ambient: boolean;
  bidirectional?: boolean;
  toSummary?: boolean;
}

interface OrchestrationFlowLinesProps {
  stageRef: React.RefObject<HTMLDivElement | null>;
  orchestratorRef: React.RefObject<HTMLDivElement | null>;
  summaryRef: React.RefObject<HTMLDivElement | null>;
  subTasks: SubTask[];
  isRunCompleted: boolean;
}

function measureRelativeBox(el: Element, containerRect: DOMRect): Box {
  const r = el.getBoundingClientRect();
  const left = r.left - containerRect.left;
  const right = r.right - containerRect.left;
  const top = r.top - containerRect.top;
  const bottom = r.bottom - containerRect.top;
  return { left, right, top, bottom, cx: (left + right) / 2 };
}

function buildRoundedOrthogonalPath(rawPts: Point[], radius = 9): string {
  const pts: Point[] = [];
  for (const p of rawPts) {
    const prev = pts[pts.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 0.5) {
      pts.push({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 });
    }
  }

  const simplified: Point[] = [];
  for (const p of pts) {
    while (simplified.length >= 2) {
      const a = simplified[simplified.length - 2];
      const b = simplified[simplified.length - 1];
      const sameX = Math.abs(a.x - b.x) < 0.6 && Math.abs(b.x - p.x) < 0.6;
      const sameY = Math.abs(a.y - b.y) < 0.6 && Math.abs(b.y - p.y) < 0.6;
      if (sameX || sameY) {
        simplified.pop();
      } else {
        break;
      }
    }
    simplified.push(p);
  }

  if (simplified.length < 2) return '';

  let d = `M ${simplified[0].x.toFixed(1)} ${simplified[0].y.toFixed(1)}`;
  for (let i = 1; i < simplified.length - 1; i++) {
    const prev = simplified[i - 1];
    const curr = simplified[i];
    const next = simplified[i + 1];
    const v1x = curr.x - prev.x;
    const v1y = curr.y - prev.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const len1 = Math.hypot(v1x, v1y);
    const len2 = Math.hypot(v2x, v2y);
    const r = Math.min(radius, len1 / 2, len2 / 2);

    if (r < 0.6) {
      d += ` L ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
      continue;
    }

    const p1x = curr.x - (v1x / len1) * r;
    const p1y = curr.y - (v1y / len1) * r;
    const p2x = curr.x + (v2x / len2) * r;
    const p2y = curr.y + (v2y / len2) * r;
    d += ` L ${p1x.toFixed(1)} ${p1y.toFixed(1)} Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)} ${p2x.toFixed(1)} ${p2y.toFixed(1)}`;
  }

  const last = simplified[simplified.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

const isWorkerRunning = (phase: SubTask['phase']) =>
  phase === 'planner' || phase === 'browser' || phase === 'critique' || phase === 'recovery';

export const OrchestrationFlowLines: React.FC<OrchestrationFlowLinesProps> = ({
  stageRef,
  orchestratorRef,
  summaryRef,
  subTasks,
  isRunCompleted,
}) => {
  const [geometry, setGeometry] = useState<{
    width: number;
    height: number;
    edges: FlowEdge[];
    ports: Array<{ key: string; x: number; y: number; active: boolean }>;
  }>({ width: 0, height: 0, edges: [], ports: [] });

  const recompute = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const stageRect = stage.getBoundingClientRect();
    if (stageRect.width < 10 || stageRect.height < 10) return;

    const orchBox = orchestratorRef.current
      ? measureRelativeBox(orchestratorRef.current, stageRect)
      : null;
    const summaryBox = summaryRef.current
      ? measureRelativeBox(summaryRef.current, stageRect)
      : null;

    const workerEls = Array.from(stage.querySelectorAll<HTMLElement>('[data-worker-id]'));
    const cardEntries = workerEls
      .map((el) => {
        const id = el.dataset.workerId;
        const task = subTasks.find((s) => s.id === id);
        if (!id || !task) return null;
        return { id, task, box: measureRelativeBox(el, stageRect) };
      })
      .filter((item): item is { id: string; task: SubTask; box: Box } => item !== null);

    if (cardEntries.length === 0) {
      setGeometry({ width: stageRect.width, height: stageRect.height, edges: [], ports: [] });
      return;
    }

    // Group measured cards into visual rows ordered top-to-bottom, left-to-right
    const sortedByTop = [...cardEntries].sort((a, b) => a.box.top - b.box.top || a.box.cx - b.box.cx);
    const rows: Array<typeof cardEntries> = [];
    for (const entry of sortedByTop) {
      const lastRow = rows[rows.length - 1];
      if (!lastRow || Math.abs(entry.box.top - lastRow[0].box.top) > 20) {
        rows.push([entry]);
      } else {
        lastRow.push(entry);
      }
    }
    rows.forEach((row) => row.sort((a, b) => a.box.cx - b.box.cx));

    const minLeft = Math.min(...cardEntries.map((c) => c.box.left));
    const maxRight = Math.max(...cardEntries.map((c) => c.box.right));
    const stageCenterX = orchBox ? orchBox.cx : summaryBox ? summaryBox.cx : stageRect.width / 2;

    const inLeftX = minLeft - 12;
    const inRightX = maxRight + 12;
    const outLeftX = minLeft - 20;
    const outRightX = maxRight + 20;
    const isSingleColStack = rows.length > 1 && rows.every((rw) => rw.length === 1);

    const isXBlocked = (x: number, fromRow: number, toRowExclusive: number) => {
      for (let r = fromRow; r < toRowExclusive; r++) {
        for (const c of rows[r]) {
          if (x >= c.box.left - 5 && x <= c.box.right + 5) {
            return true;
          }
        }
      }
      return false;
    };

    const row0Top = Math.min(...rows[0].map((c) => c.box.top));
    const lastRowIdx = rows.length - 1;
    const lastRowBottom = Math.max(...rows[lastRowIdx].map((c) => c.box.bottom));
    const fanY = orchBox ? orchBox.bottom + (row0Top - orchBox.bottom) * 0.5 : row0Top - 16;
    const mergeY = summaryBox
      ? lastRowBottom + (summaryBox.top - lastRowBottom) * 0.5
      : lastRowBottom + 16;

    const edges: FlowEdge[] = [];
    const ports: Array<{ key: string; x: number; y: number; active: boolean }> = [];
    const anyWorkerRunning = subTasks.some((s) => isWorkerRunning(s.phase));

    if (orchBox) {
      ports.push({
        key: 'orch-out',
        x: orchBox.cx,
        y: orchBox.bottom,
        active: anyWorkerRunning || isRunCompleted,
      });
    }
    if (summaryBox) {
      ports.push({
        key: 'summary-in',
        x: summaryBox.cx,
        y: summaryBox.top,
        active: isRunCompleted || subTasks.some((s) => s.phase === 'completed'),
      });
    }

    rows.forEach((row, rIdx) => {
      const currRowTop = Math.min(...row.map((c) => c.box.top));
      const prevRowBottom = rIdx > 0 ? Math.max(...rows[rIdx - 1].map((c) => c.box.bottom)) : 0;
      const rowGapTopY =
        rIdx > 0 ? currRowTop - Math.min(13, (currRowTop - prevRowBottom) * 0.36) : fanY;

      const currRowBottom = Math.max(...row.map((c) => c.box.bottom));
      const nextRowTop =
        rIdx < lastRowIdx ? Math.min(...rows[rIdx + 1].map((c) => c.box.top)) : 0;
      const rowGapBottomY =
        rIdx < lastRowIdx
          ? currRowBottom + Math.min(13, (nextRowTop - currRowBottom) * 0.36)
          : mergeY;

      row.forEach((entry) => {
        const { id, task, box } = entry;
        const running = isWorkerRunning(task.phase);
        const done = task.phase === 'completed';

        if (orchBox) {
          ports.push({
            key: `in-${id}`,
            x: box.cx,
            y: box.top,
            active: running || done,
          });

          let inPts: Point[];
          if (rIdx === 0) {
            inPts = [
              { x: orchBox.cx, y: orchBox.bottom },
              { x: orchBox.cx, y: fanY },
              { x: box.cx, y: fanY },
              { x: box.cx, y: box.top },
            ];
          } else if (!isSingleColStack && !isXBlocked(orchBox.cx, 0, rIdx)) {
            inPts = [
              { x: orchBox.cx, y: orchBox.bottom },
              { x: orchBox.cx, y: rowGapTopY },
              { x: box.cx, y: rowGapTopY },
              { x: box.cx, y: box.top },
            ];
          } else {
            const railX = isSingleColStack ? inLeftX : box.cx < stageCenterX ? inLeftX : inRightX;
            inPts = [
              { x: orchBox.cx, y: orchBox.bottom },
              { x: orchBox.cx, y: fanY },
              { x: railX, y: fanY },
              { x: railX, y: rowGapTopY },
              { x: box.cx, y: rowGapTopY },
              { x: box.cx, y: box.top },
            ];
          }

          const dIn = buildRoundedOrthogonalPath(inPts);
          if (dIn) {
            edges.push({
              key: `fan-${id}`,
              d: dIn,
              active: running || done,
              running,
              ambient: !running && isRunCompleted,
              bidirectional: true,
            });
          }
        }

        if (summaryBox) {
          ports.push({
            key: `out-${id}`,
            x: box.cx,
            y: box.bottom,
            active: done,
          });

          let outPts: Point[];
          if (rIdx === lastRowIdx) {
            outPts = [
              { x: box.cx, y: box.bottom },
              { x: box.cx, y: mergeY },
              { x: summaryBox.cx, y: mergeY },
              { x: summaryBox.cx, y: summaryBox.top },
            ];
          } else {
            const railX = isSingleColStack ? outRightX : box.cx < stageCenterX ? outLeftX : outRightX;
            outPts = [
              { x: box.cx, y: box.bottom },
              { x: box.cx, y: rowGapBottomY },
              { x: railX, y: rowGapBottomY },
              { x: railX, y: mergeY },
              { x: summaryBox.cx, y: mergeY },
              { x: summaryBox.cx, y: summaryBox.top },
            ];
          }

          const dOut = buildRoundedOrthogonalPath(outPts);
          if (dOut) {
            edges.push({
              key: `merge-${id}`,
              d: dOut,
              active: done,
              running: anyWorkerRunning && done,
              ambient: !anyWorkerRunning && isRunCompleted && done,
            });
          }
        }
      });
    });

    setGeometry({
      width: stageRect.width,
      height: stageRect.height,
      edges,
      ports,
    });
  }, [orchestratorRef, stageRef, subTasks, summaryRef, isRunCompleted]);

  useLayoutEffect(() => {
    recompute();
  }, [recompute]);

  useEffect(() => {
    recompute();
    const stage = stageRef.current;
    if (!stage) {
      window.addEventListener('resize', recompute);
      return () => {
        window.removeEventListener('resize', recompute);
      };
    }

    const resizeObserver = new ResizeObserver(() => {
      recompute();
    });
    resizeObserver.observe(document.documentElement);
    if (stage.parentElement) resizeObserver.observe(stage.parentElement);
    resizeObserver.observe(stage);
    const gridEl = stage.querySelector('.ex-cards-grid');
    if (gridEl) resizeObserver.observe(gridEl);
    if (orchestratorRef.current) resizeObserver.observe(orchestratorRef.current);
    if (summaryRef.current) resizeObserver.observe(summaryRef.current);
    stage.querySelectorAll('[data-worker-id]').forEach((el) => resizeObserver.observe(el));

    const mutationObserver = new MutationObserver(() => {
      recompute();
    });
    mutationObserver.observe(stage, { childList: true, subtree: true });

    window.addEventListener('resize', recompute);

    return () => {
      resizeObserver.disconnect();
      mutationObserver.disconnect();
      window.removeEventListener('resize', recompute);
    };
  }, [recompute, stageRef, orchestratorRef, summaryRef, subTasks, isRunCompleted]);

  if (geometry.edges.length === 0) return null;

  return (
    <svg
      className="ex-flow-svg"
      viewBox={`0 0 ${Math.max(1, geometry.width)} ${Math.max(1, geometry.height)}`}
      aria-hidden="true"
    >
      <defs>
        <marker
          id="carule-arrow-end"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto"
        >
          <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="currentColor" />
        </marker>
        <marker
          id="carule-arrow-start"
          viewBox="0 0 10 10"
          refX="2"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto"
        >
          <path d="M 9 1.5 L 1.5 5 L 9 8.5 z" fill="currentColor" />
        </marker>
      </defs>
      {geometry.edges.map((edge) => (
        <path
          key={`${edge.key}-track`}
          d={edge.d}
          className={`ex-flow-track ${edge.active ? 'is-active' : ''}`}
          markerStart={edge.bidirectional ? 'url(#carule-arrow-start)' : undefined}
          markerEnd="url(#carule-arrow-end)"
        />
      ))}
      {geometry.edges.map((edge) =>
        edge.running || edge.ambient ? (
          <path
            key={`${edge.key}-signal`}
            d={edge.d}
            className={`ex-flow-signal ${
              edge.running ? 'is-running' : edge.ambient ? 'is-ambient' : ''
            }`}
          />
        ) : null
      )}
      {geometry.ports.map((port) => (
        <circle
          key={port.key}
          cx={port.x}
          cy={port.y}
          r={2.5}
          className={`ex-flow-port ${port.active ? 'is-active' : ''}`}
        />
      ))}
    </svg>
  );
};
