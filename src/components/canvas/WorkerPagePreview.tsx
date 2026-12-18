import React from 'react';
import { Globe, Search } from 'lucide-react';
import type { SubTask } from '../../types/agent';

type SiteKind = 'github' | 'linear' | 'notion' | 'search' | 'generic';

interface WorkerPagePreviewProps {
  subTask: SubTask;
  isRunning: boolean;
  onWatch: (subTaskId: string) => void;
}

const detectSiteKind = (sub: SubTask): SiteKind => {
  if (sub.targetUrl.startsWith('carule://')) return 'search';
  let host = '';
  try {
    host = new URL(sub.targetUrl).hostname.toLowerCase();
  } catch {
    host = '';
  }
  const source = `${host} ${sub.targetApp}`.toLowerCase();
  if (source.includes('github')) return 'github';
  if (source.includes('linear')) return 'linear';
  if (source.includes('notion') || source.includes('docs.carule') || source.includes('knowledge')) {
    return 'notion';
  }
  if (source.includes('wikipedia') || source.includes('search')) {
    return 'search';
  }
  return 'generic';
};

const getHostLabel = (sub: SubTask): { host: string; searchQuery: string | null } => {
  try {
    if (sub.targetUrl.startsWith('carule://')) {
      const q = new URL(sub.targetUrl.replace('carule://', 'https://carule.local/')).searchParams.get('q');
      return { host: 'carule.search', searchQuery: q };
    }
    return {
      host: new URL(sub.targetUrl).hostname.replace(/^www\./, ''),
      searchQuery: null,
    };
  } catch {
    return { host: sub.targetApp, searchQuery: null };
  }
};

const SiteBrandIcon: React.FC<{ kind: SiteKind }> = ({ kind }) => {
  if (kind === 'github') {
    return (
      <svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8" />
      </svg>
    );
  }
  if (kind === 'linear') {
    return (
      <svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        <path d="M1.1 9.65a7.02 7.02 0 0 0 5.25 5.25L1.1 9.65Zm-.32-1.8 7.37 7.37c.35-.02.7-.07 1.03-.15L.93 6.82c-.08.33-.13.68-.15 1.03Zm.95-2.36 9.78 9.78c.31-.12.6-.26.89-.43L2.16 4.6c-.17.29-.31.58-.43.89Zm1.42-1.72 9.08 9.08A7 7 0 0 0 3.15 3.77Z" />
      </svg>
    );
  }
  if (kind === 'notion') {
    return (
      <svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
        <rect x="2.5" y="2" width="11" height="12" rx="2" />
        <path d="M5.5 5.5h5M5.5 8h5M5.5 10.5h3.2" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === 'search') {
    return <Search size={10} />;
  }
  return <Globe size={10} />;
};

export const WorkerPagePreview: React.FC<WorkerPagePreviewProps> = ({
  subTask,
  isRunning,
  onWatch,
}) => {
  const siteKind = detectSiteKind(subTask);
  const { host, searchQuery } = getHostLabel(subTask);
  const recentSteps = subTask.steps.slice(-3);
  const latestStep = subTask.steps[subTask.steps.length - 1];
  const latestCaption =
    latestStep?.humanCaption || latestStep?.action || subTask.currentAction;
  const activeMmid = latestStep?.mmid;

  const isEmptyOrWaiting =
    subTask.phase === 'waiting_hitl' ||
    subTask.phase === 'paused' ||
    (subTask.progress === 0 && !isRunning && subTask.phase !== 'completed');

  const extractedEntries = subTask.extractedFields
    ? Object.entries(subTask.extractedFields).slice(0, 3)
    : [];

  return (
    <button
      type="button"
      className={`ex-worker-preview ${isRunning ? 'is-live' : ''} ${
        subTask.phase === 'completed' ? 'is-done' : ''
      }`}
      onClick={() => onWatch(subTask.id)}
      aria-label={`Open live preview for ${subTask.targetApp}`}
    >
      {subTask.frameDataUrl ? (
        <div className="ex-preview-live-frame">
          <img
            src={subTask.frameDataUrl}
            alt={`${subTask.targetApp} live viewport`}
            className="ex-worker-preview-img"
          />
          {isRunning && (
            <>
              <span className="ex-preview-live-pill">
                <span className="ex-preview-tag-dot" aria-hidden="true" />
                <span>Live</span>
              </span>
              {latestCaption && (
                <span className="ex-preview-caption">
                  {activeMmid ? `[${activeMmid}] ` : ''}
                  {latestCaption}
                </span>
              )}
            </>
          )}
        </div>
      ) : (
        <div className={`ex-preview-canvas is-kind-${siteKind}`}>
          {isRunning && (
            <span className="ex-preview-live-pill">
              <span className="ex-preview-tag-dot" aria-hidden="true" />
              <span>Working</span>
            </span>
          )}

          {isEmptyOrWaiting ? (
            <div className="ex-preview-paused-state">
              <span className="ex-preview-empty-icon" aria-hidden="true">
                <SiteBrandIcon kind={siteKind} />
              </span>
              <span>
                {subTask.phase === 'waiting_hitl'
                  ? 'Needs approval'
                  : subTask.currentAction.toLowerCase().includes('queued')
                  ? 'Waiting for Stage 1 handoff'
                  : subTask.phase === 'paused'
                  ? 'Paused · Take over ready'
                  : 'No page yet'}
              </span>
            </div>
          ) : (
            <div className="ex-mini-ui" aria-hidden="true">
              <div className="ex-mini-header">
                <span className="ex-mini-brand">
                  {searchQuery ? `search · ${searchQuery}` : subTask.targetUrl}
                </span>
                <span className="ex-mini-badge">
                  {subTask.phase === 'completed'
                    ? `${subTask.steps.length} steps`
                    : `${subTask.progress}%`}
                </span>
              </div>

              {recentSteps.length > 0 ? (
                <div className="ex-mini-list">
                  {recentSteps.map((step, idx) => {
                    const isLatest = idx === recentSteps.length - 1;
                    return (
                      <div
                        key={step.id}
                        className={`ex-mini-item ${isRunning && isLatest ? 'is-target' : ''}`}
                      >
                        <span className="ex-mini-step-phase">{step.phase}</span>
                        <span className="ex-mini-item-text">{step.action}</span>
                        {step.mmid && <span className="ex-mini-badge">{step.mmid}</span>}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="ex-mini-doc-page">
                  <div className="ex-mini-doc-title">{subTask.title || host}</div>
                  {extractedEntries.length > 0 ? (
                    <div className="ex-mini-kv-list">
                      {extractedEntries.map(([k, v]) => (
                        <div key={k} className="ex-mini-kv">
                          <span>{k}</span>
                          <strong>{v}</strong>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="ex-mini-doc-body">
                      {subTask.extractedSummary || subTask.currentAction}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {isRunning && (
            <>
              <span className="ex-preview-scanline" aria-hidden="true" />
              <span className="ex-preview-caption">
                {activeMmid ? `[${activeMmid}] ` : ''}
                {latestCaption}
              </span>
            </>
          )}
        </div>
      )}
    </button>
  );
};

export default WorkerPagePreview;
