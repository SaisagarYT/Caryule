import React, { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, Download, Sparkles } from 'lucide-react';
import type { TaskRun } from '../../types/agent';

interface EndSummaryCardProps {
  run: TaskRun;
}

export const EndSummaryCard: React.FC<EndSummaryCardProps> = ({ run }) => {
  const [copied, setCopied] = useState(false);
  const [showTable, setShowTable] = useState(false);

  const handleCopy = () => {
    if (!run.aggregatedResult?.markdown) return;
    navigator.clipboard?.writeText(run.aggregatedResult.markdown);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleExport = () => {
    if (!run.aggregatedResult?.markdown) return;
    const blob = new Blob([run.aggregatedResult.markdown], {
      type: 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `carule-summary-${run.id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="ex-summary-card" aria-label="End Summary Agent">
      <div className="ex-summary-head">
        <div className="flex items-center gap-2">
          <Sparkles size={14} className="text-[var(--attention)]" />
          <span className="ex-summary-title">End Summary Agent</span>
          {run.metrics && (
            <span className="ex-summary-badge">
              {run.metrics.speedupPercent > 0
                ? `${run.metrics.speedupPercent}% faster · `
                : ''}
              {run.subTasks.length} workers · {run.metrics.totalSteps} steps
            </span>
          )}
        </div>

        {run.aggregatedResult && (
          <div className="flex items-center gap-1.5">
            {run.aggregatedResult.table && (
              <button
                type="button"
                className="ex-summary-btn"
                aria-expanded={showTable}
                onClick={() => setShowTable((v) => !v)}
              >
                <span>Table</span>
                {showTable ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              </button>
            )}
            <button type="button" className="ex-summary-btn" onClick={handleCopy}>
              {copied ? <Check size={12} /> : <Copy size={12} />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
            <button type="button" className="ex-summary-btn" onClick={handleExport}>
              <Download size={12} />
              <span>.md</span>
            </button>
          </div>
        )}
      </div>

      {run.aggregatedResult ? (
        <div className="ex-summary-body">
          <p className="ex-summary-text">{run.aggregatedResult.summary}</p>
          {showTable && run.aggregatedResult.table && (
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
          )}
        </div>
      ) : (
        <p className="ex-summary-pending">
          Collecting isolated outputs across {run.subTasks.length} agent workers...
        </p>
      )}
    </section>
  );
};

export default EndSummaryCard;
