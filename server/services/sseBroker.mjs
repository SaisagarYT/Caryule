/**
 * Server-Sent Events (SSE) pub/sub broker isolated per runId.
 */
const listeners = new Map();

export function emitSseEvent(runId, event, data) {
  const subs = listeners.get(runId);
  if (!subs || subs.size === 0) return;
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of subs) {
    res.write(payload);
  }
}

export function subscribeToRun(runId, res) {
  if (!listeners.has(runId)) listeners.set(runId, new Set());
  listeners.get(runId).add(res);
  return () => {
    const set = listeners.get(runId);
    if (!set) return;
    set.delete(res);
    if (set.size === 0) listeners.delete(runId);
  };
}
