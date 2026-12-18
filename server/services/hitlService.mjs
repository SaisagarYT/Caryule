import crypto from 'node:crypto';
import { recordHitlCreated, recordHitlResolved } from '../db/repositories/auditRepo.mjs';
import { emitSseEvent } from './sseBroker.mjs';

const pendingHitl = new Map();

export function requestHitlApproval(runId, subTaskId, kind, reason) {
  return new Promise((resolve) => {
    const hitlId = `hitl-${crypto.randomUUID().slice(0, 8)}`;
    pendingHitl.set(hitlId, { runId, subTaskId, resolve });
    recordHitlCreated({ id: hitlId, runId, subTaskId, kind, reason });
    emitSseEvent(runId, 'hitl_required', { hitlId, runId, subTaskId, kind, reason });
  });
}

export function resolveHitl(hitlId, approved) {
  const entry = pendingHitl.get(hitlId);
  if (!entry) return false;
  pendingHitl.delete(hitlId);
  const decision = Boolean(approved);
  recordHitlResolved(hitlId, decision);
  entry.resolve(decision);
  return true;
}
