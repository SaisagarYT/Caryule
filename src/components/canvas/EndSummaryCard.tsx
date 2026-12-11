import React, { useState } from 'react';
import type { TaskRun } from '../../types/agent';

interface EndSummaryCardProps {
  run: TaskRun;
}

type SummaryTab = 'summary' | 'table';

export const EndSummaryCard: React.FC<EndSummaryCardProps> = ({ run }) => {
  const [activeTab, setActiveTab] = useState<SummaryTab>('summary');
  const [exported, setExported] = useState(false);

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

  return (
    <section className="saas-tray ex-summary-tray" aria-label="End Summary Agent">
      {/* Top Tray Header Strip */}
      <div className="saas-tray-header ex-summary-tray-head">
        <span className="saas-kicker">End Summary Agent</span>

        <div className="ex-summary-head-right">
          {run.metrics && (
            <span className="saas-kicker saas-metric-num ex-summary-metrics">
              {run.metrics.speedupPercent > 0 ? `${run.metrics.speedupPercent}% FASTER · ` : ''}
              {run.subTasks.length} WORKERS
            </span>
          )}

          {run.aggregatedResult && (
            <div className="saas-segmented ex-summary-tabs" role="group" aria-label="Summary view">
              <button
                type="button"
                className={`saas-segmented-btn ${activeTab === 'summary' ? 'is-active' : ''}`}
                aria-pressed={activeTab === 'summary'}
                onClick={() => setActiveTab('summary')}
              >
                Summary
              </button>
              {hasTable && (
                <button
                  type="button"
                  className={`saas-segmented-btn ${activeTab === 'table' ? 'is-active' : ''}`}
                  aria-pressed={activeTab === 'table'}
                  onClick={() => setActiveTab('table')}
                >
                  Table
                </button>
              )}
              <button
                type="button"
                className="saas-segmented-btn"
                onClick={handleExport}
                title="Download Markdown & copy to clipboard"
              >
                {exported ? 'Exported' : 'Export'}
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
      </div>
    </section>
  );
};

export default EndSummaryCard;
