import React from "react";
import type { LintReport } from "../core/linter.ts";

interface LinterPanelProps {
  report: LintReport;
}

export const LinterPanel: React.FC<LinterPanelProps> = ({ report }) => {
  const tone = report.hasCriticalBlocker ? "err" : report.score >= 85 ? "ok" : "warn";

  return (
    <div className="panel-stack">
      <div className={`score-banner ${tone}`}>
        <div>
          <span className="stat-label">2026 Context Score</span>
          <strong className="score-big">{report.score}/100</strong>
        </div>
        <span className="muted">
          {report.passedCount}/{report.totalRules} rules passing
          {report.hasCriticalBlocker ? " · Critical blocker!" : ""}
        </span>
      </div>

      <ul className="lint-list">
        {report.findings.map((f) => (
          <li key={f.id} className={`lint-item sev-${f.severity}`}>
            <div className="lint-head">
              <strong>
                {f.id} · {f.name}
              </strong>
              <span className={`pill pill-${f.severity}`}>{f.severity.toUpperCase()}</span>
            </div>
            <p className="lint-msg">{f.message}</p>
            {f.severity !== "pass" && f.fixHint && <p className="lint-hint">Fix: {f.fixHint}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
};
