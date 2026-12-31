import React, { useMemo, useState } from 'react';
import { BookmarkPlus, Check, Download } from '../common/AppPixelIcon';
import { useAgentStore } from '../../store/useAgentStore';
import type { TaskRun } from '../../types/agent';
import { MarkdownView } from '../common/MarkdownView';

interface EndSummaryCardProps {
  run: TaskRun;
}

type SummaryTab = 'summary' | 'table';

export const EndSummaryCard: React.FC<EndSummaryCardProps> = ({ run }) => {
  const { savedSkills, saveRunAsSkill } = useAgentStore();
  const [activeTab, setActiveTab] = useState<SummaryTab>('summary');
  const [exported, setExported] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  const normalizedGoal = run.goal.trim().toLowerCase();
  const existingSkill = useMemo(
    () =>
      savedSkills.find(
        (s) =>
          (run.replayedSkillId && s.id === run.replayedSkillId) ||
          s.goalTemplate.trim().toLowerCase() === normalizedGoal
      ) || null,
    [savedSkills, run.replayedSkillId, normalizedGoal]
  );

  const handleSaveSkill = () => {
    if (existingSkill) return;
    saveRunAsSkill(run);
    setJustSaved(true);
    setTimeout(() => setJustSaved(false), 2000);
  };

  const handleExport = () => {
    const fallbackMd = `# ${run.goal}\n\n${run.subTasks
      .map((s) => `- **${s.contextId} (${s.targetApp})**: ${s.extractedSummary || s.currentAction}`)
      .join('\n')}`;
    const content = run.aggregatedResult?.markdown || fallbackMd;

    navigator.clipboard?.writeText(content);
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `carule-summary-${run.id}.md`;
    a.click();
    URL.revokeObjectURL(url);
    setExported(true);
    setTimeout(() => setExported(false), 1600);
  };

  const hasTable = Boolean(run.aggregatedResult?.table);
  const summaryLines =
    run.aggregatedResult?.bullets && run.aggregatedResult.bullets.length > 0
      ? run.aggregatedResult.bullets
      : run.aggregatedResult?.summary
      ? [run.aggregatedResult.summary]
      : [];
  const markdownContent = useMemo(() => {
    if (!run.aggregatedResult) return '';
    if (run.aggregatedResult.markdown?.trim()) {
      return run.aggregatedResult.markdown;
    }
    if (summaryLines.length > 0) {
      return summaryLines.map((line) => `- ${line}`).join('\n');
    }
    return run.aggregatedResult.summary || '';
  }, [run.aggregatedResult, summaryLines]);

  const isSkillSaved = Boolean(existingSkill || justSaved);

  return (
    <section className="saas-tray ex-summary-tray" aria-label="End Summary Agent">
      {/* Top Tray Header Strip */}
      <div className="saas-tray-header ex-summary-tray-head">
        <span className="saas-kicker">End Summary Agent</span>

        <div className="ex-summary-head-right">
          {run.metrics && (
            <span className="saas-kicker saas-metric-num ex-summary-metrics">
              {run.metrics.speedupPercent > 0 ? `${run.metrics.speedupPercent}% FASTER · ` : ''}
              {run.subTasks.length} {run.subTasks.length === 1 ? 'WORKER' : 'WORKERS'}
            </span>
          )}

          {run.aggregatedResult && hasTable && (
            <div className="saas-segmented ex-summary-tabs" role="group" aria-label="Summary view">
              <button
                type="button"
                className={`saas-segmented-btn ${activeTab === 'summary' ? 'is-active' : ''}`}
                aria-pressed={activeTab === 'summary'}
                onClick={() => setActiveTab('summary')}
              >
                Summary
              </button>
              <button
                type="button"
                className={`saas-segmented-btn ${activeTab === 'table' ? 'is-active' : ''}`}
                aria-pressed={activeTab === 'table'}
                onClick={() => setActiveTab('table')}
              >
                Table
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Crisp Elevated Inner Summary Card */}
      <div className="saas-tray-card ex-summary-inner-card">
        {run.aggregatedResult ? (
          activeTab === 'table' && run.aggregatedResult.table ? (
            <div className="ex-summary-table-wrap">
              <table className="ex-summary-table">
                <thead>
                  <tr>
                    {run.aggregatedResult.table.columns.map((c) => (
                      <th key={c} scope="col">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {run.aggregatedResult.table.rows.map((r, i) => (
                    <tr key={i}>
                      {r.map((cell, cIdx) => (
                        <td key={cIdx}>{cell}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : markdownContent ? (
            <MarkdownView content={markdownContent} />
          ) : (
            <ul className="ex-summary-bullets">
              {summaryLines.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          )
        ) : (
            <p className="ex-summary-pending">
              Collecting isolated outputs across {run.subTasks.length} agent workers...
            </p>
          )}

        {run.aggregatedResult && (
          <div className="ex-summary-skill-footer">
            <div className="ex-summary-skill-meta">
              <span>
                {isSkillSaved
                  ? 'Saved to your + Workflows menu for fast reuse.'
                  : 'Save this workflow to replay it from your + Workflows menu.'}
              </span>
            </div>

            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="ex-ghost-btn"
                onClick={handleExport}
                title="Download Markdown & copy to clipboard"
              >
                <Download size={12} />
                <span>{exported ? 'Exported' : 'Export'}</span>
              </button>

              <button
                type="button"
                className={`ex-skill-save-btn ${isSkillSaved ? 'is-saved' : ''}`}
                disabled={isSkillSaved}
                onClick={handleSaveSkill}
              >
                {isSkillSaved ? <Check size={13} /> : <BookmarkPlus size={13} />}
                <span>{isSkillSaved ? 'Saved as Skill' : 'Save as Skill'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

export default EndSummaryCard;
