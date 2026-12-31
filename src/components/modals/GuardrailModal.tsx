import React, { useEffect, useRef, useState } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  Bot,
  Globe,
  Terminal,
  Check,
  Hand,
  XCircle,
  X,
} from '../common/AppPixelIcon';
import { useAgentStore } from '../../store/useAgentStore';
import { resolveHitl } from '../../services/agentApi';
import type { HITLRequest } from '../../types/agent';
import './GuardrailModal.css';

const getKindMeta = (request: HITLRequest) => {
  switch (request.kind) {
    case 'url_policy':
      return {
        badge: 'URL Policy Intercept',
        approveLabel: 'Allow Local Once',
        Icon: ShieldAlert,
      };
    case 'obstacle':
      return {
        badge: `Obstacle · ${(request.obstacleType || 'Challenge').toUpperCase()}`,
        approveLabel: 'Resume After Solving',
        Icon: AlertTriangle,
      };
    case 'sensitive_action':
    default:
      return {
        badge: 'Human Approval Guardrail',
        approveLabel: 'Approve Once',
        Icon: ShieldCheck,
      };
  }
};

export const GuardrailModal: React.FC = () => {
  const pendingHitl = useAgentStore((s) => s.pendingHitl);
  const runs = useAgentStore((s) => s.runs);
  const vaultCredentials = useAgentStore((s) => s.vaultCredentials);
  const addVaultCredential = useAgentStore((s) => s.addVaultCredential);
  const updateVaultPermission = useAgentStore((s) => s.updateVaultPermission);
  const activeSpaceId = useAgentStore((s) => s.activeSpaceId);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [trustDomainForSpace, setTrustDomainForSpace] = useState(false);

  const activeRequest = pendingHitl[0] || null;
  const parentRun = activeRequest
    ? runs.find((r) => r.id === activeRequest.runId)
    : undefined;
  const targetSubTask = parentRun?.subTasks.find(
    (s) => s.id === activeRequest?.subTaskId
  );

  useEffect(() => {
    setTrustDomainForSpace(false);
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (activeRequest && !dialog.open) {
      dialog.showModal();
    } else if (!activeRequest && dialog.open) {
      dialog.close();
    }
  }, [activeRequest]);

  const handleDecision = async (decision: 'approve' | 'manual' | 'reject') => {
    if (!activeRequest) return;
    if (decision === 'approve' && trustDomainForSpace && activeRequest.kind !== 'url_policy') {
      const spaceId = targetSubTask?.spaceId || activeSpaceId;
      const existing = vaultCredentials.find(
        (c) => c.domain === activeRequest.domain && c.spaceId === spaceId
      );
      if (existing) {
        updateVaultPermission(existing.id, 'allow_space');
      } else {
        addVaultCredential({
          domain: activeRequest.domain,
          username: 'space-session',
          spaceId,
          permission: 'allow_space',
        });
      }
    }
    await resolveHitl(activeRequest.id, decision);
  };

  const handleDialogCancel = (e: React.SyntheticEvent<HTMLDialogElement>) => {
    e.preventDefault();
    if (activeRequest) {
      void handleDecision('reject');
    }
  };

  const meta = activeRequest ? getKindMeta(activeRequest) : null;
  const KindIcon = meta?.Icon || ShieldAlert;

  return (
    <dialog
      ref={dialogRef}
      className="guardrail-modal-dialog"
      aria-labelledby="guardrail-modal-title"
      aria-describedby="guardrail-modal-desc"
      onCancel={handleDialogCancel}
    >
      {activeRequest && meta && (
        <div className="guardrail-modal-surface">
          {/* Header */}
          <header className="guardrail-modal-header">
            <div className="guardrail-header-left">
              <span
                className={`guardrail-kind-icon risk-${activeRequest.risk}`}
                aria-hidden="true"
              >
                <KindIcon size={17} strokeWidth={2.1} />
              </span>
              <div className="guardrail-header-badges">
                <span className="guardrail-kind-badge">{meta.badge}</span>
                <span className={`guardrail-risk-pill risk-${activeRequest.risk}`}>
                  {activeRequest.risk} risk
                </span>
                {pendingHitl.length > 1 && (
                  <span className="guardrail-queue-pill">
                    1 of {pendingHitl.length} pending
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              className="guardrail-close-btn"
              onClick={() => void handleDecision('reject')}
              aria-label="Reject action and close dialog"
              title="Reject & Abort Subtask (Esc)"
            >
              <X size={16} strokeWidth={2} />
            </button>
          </header>

          {/* Body */}
          <div className="guardrail-modal-body">
            <h2 id="guardrail-modal-title" className="guardrail-modal-title">
              {activeRequest.title}
            </h2>
            <p id="guardrail-modal-desc" className="guardrail-modal-desc">
              {activeRequest.description}
            </p>

            {/* Context & Domain Telemetry Box */}
            <div className="guardrail-meta-card">
              <div className="guardrail-meta-row">
                <span className="guardrail-meta-label">
                  <Bot size={13} />
                  Isolated Task Worker
                </span>
                <span className="guardrail-meta-value">
                  <code>{targetSubTask?.contextId || activeRequest.subTaskId}</code>
                  {targetSubTask ? ` · ${targetSubTask.targetApp}` : ''}
                </span>
              </div>

              <div className="guardrail-meta-row">
                <span className="guardrail-meta-label">
                  <Globe size={13} />
                  Target Destination
                </span>
                <span className="guardrail-meta-value guardrail-domain-wrap">
                  <span className="guardrail-domain-text">{activeRequest.domain}</span>
                  <span
                    className={`guardrail-policy-tag policy-${activeRequest.policyStatus}`}
                  >
                    {activeRequest.policyStatus}
                  </span>
                </span>
              </div>

              {parentRun && (
                <div className="guardrail-meta-row">
                  <span className="guardrail-meta-label">Supervisor Goal</span>
                  <span className="guardrail-meta-value guardrail-goal-clamp">
                    {parentRun.goal}
                  </span>
                </div>
              )}
            </div>

            {/* Action Payload Preview */}
            {activeRequest.actionPreview && (
              <div className="guardrail-preview-box">
                <div className="guardrail-preview-header">
                  <Terminal size={12} />
                  <span>Action Preview</span>
                  {activeRequest.actionPreview.mmid && (
                    <code className="guardrail-mmid-chip">
                      mmid:{activeRequest.actionPreview.mmid}
                    </code>
                  )}
                  <code className="guardrail-tool-chip">
                    {activeRequest.actionPreview.tool}
                  </code>
                </div>
                {activeRequest.actionPreview.payloadSummary && (
                  <p className="guardrail-preview-summary">
                    {activeRequest.actionPreview.payloadSummary}
                  </p>
                )}
              </div>
            )}

            {activeRequest.kind !== 'url_policy' && (
              <label className="guardrail-trust-row">
                <input
                  type="checkbox"
                  checked={trustDomainForSpace}
                  onChange={(e) => setTrustDomainForSpace(e.target.checked)}
                />
                <span>
                  Remember Local Vault permission for <strong>{activeRequest.domain}</strong> in this Space
                </span>
              </label>
            )}

            <p className="guardrail-isolation-note">
              Other concurrent browser contexts remain isolated and continue executing normally while this context awaits your decision.
            </p>
          </div>

          {/* Footer Actions */}
          <footer className="guardrail-modal-footer">
            <span className="guardrail-esc-hint">
              Press <kbd>Esc</kbd> to reject safely
            </span>
            <div className="guardrail-actions-group">
              <button
                type="button"
                className="guardrail-btn guardrail-btn-danger"
                onClick={() => void handleDecision('reject')}
              >
                <XCircle size={14} />
                <span>Reject &amp; Abort Task</span>
              </button>

              <button
                type="button"
                className="guardrail-btn guardrail-btn-secondary"
                onClick={() => void handleDecision('manual')}
              >
                <Hand size={14} />
                <span>Take Manual Control</span>
              </button>

              <button
                type="button"
                className="guardrail-btn guardrail-btn-primary"
                onClick={() => void handleDecision('approve')}
              >
                <Check size={14} strokeWidth={2.4} />
                <span>{meta.approveLabel}</span>
              </button>
            </div>
          </footer>
        </div>
      )}
    </dialog>
  );
};

export default GuardrailModal;
