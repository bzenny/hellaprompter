import React from "react";
import { createBrowserGenAIClient } from "../core/eval.ts";
import {
  runMultiStagePipelineLoop,
  runOutputRepairLoop,
  runPromptOptimizerLoop,
  type MultiStageLoopResult,
  type OutputRepairResult,
  type PromptOptimizerResult,
} from "../core/loops.ts";
import { clampIterations } from "../core/storage.ts";
import { GEMINI_MODELS, type GeminiModelId, type LoopConfig, type LoopStageConfig, type StudioAsset } from "../core/types.ts";

interface LoopPanelProps {
  asset: StudioAsset;
  apiKey: string;
  onChange: (patch: Partial<StudioAsset>) => void;
  onAdoptOptimizedPrompt: (optimizedText: string) => void;
}

type AnyLoopResult = OutputRepairResult | PromptOptimizerResult | MultiStageLoopResult;

export const LoopPanel: React.FC<LoopPanelProps> = ({
  asset,
  apiKey,
  onChange,
  onAdoptOptimizedPrompt,
}) => {
  const [running, setRunning] = React.useState(false);
  const [statusMsg, setStatusMsg] = React.useState("");
  const [result, setResult] = React.useState<AnyLoopResult | null>(null);
  const [selectedCaseIdx, setSelectedCaseIdx] = React.useState(0);
  const abortRef = React.useRef<AbortController | null>(null);

  const cfg = asset.loopConfig;

  const updateCfg = (patch: Partial<LoopConfig>) => {
    onChange({ loopConfig: { ...cfg, ...patch } });
  };

  const addStage = () => {
    const next: LoopStageConfig = {
      id: `st-${Date.now().toString(36)}`,
      name: `Stage ${cfg.stages.length + 1}`,
      model: asset.defaultModel,
      instruction: "Refine the previous stage output.",
      assertions: [],
      gateRequired: true,
    };
    updateCfg({ stages: [...cfg.stages, next] });
  };

  const updateStage = (id: string, patch: Partial<LoopStageConfig>) => {
    updateCfg({ stages: cfg.stages.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  };

  const removeStage = (id: string) => {
    updateCfg({ stages: cfg.stages.filter((s) => s.id !== id) });
  };

  const runLoop = async () => {
    if (!apiKey.trim()) {
      setStatusMsg("Enter your BYOK Gemini API key in the top bar first.");
      return;
    }
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setRunning(true);
    setResult(null);
    setStatusMsg(`Running ${cfg.pattern} loop (max ${cfg.maxIterations} iterations)…`);
    try {
      const client = createBrowserGenAIClient(apiKey);
      const tc = asset.testCases[selectedCaseIdx] || asset.testCases[0];
      if (!tc) {
        setStatusMsg("Add at least one test case in the Eval tab first.");
        return;
      }

      if (cfg.pattern === "output-repair") {
        const res = await runOutputRepairLoop({
          asset,
          testCase: tc,
          model: asset.defaultModel,
          maxIterations: cfg.maxIterations,
          client,
          signal: ctrl.signal,
          onStep: (s) =>
            setStatusMsg(`Iteration ${s.iteration}: ${s.score.passedCount}/${s.score.totalCount} assertions passed`),
        });
        setResult(res);
        setStatusMsg(`Output repair finished: ${res.status} (${res.iterationsRun}/${res.maxIterations} iterations).`);
      } else if (cfg.pattern === "prompt-optimizer") {
        const res = await runPromptOptimizerLoop({
          asset,
          model: asset.defaultModel,
          maxIterations: cfg.maxIterations,
          targetPassRate: cfg.targetPassRate,
          client,
          signal: ctrl.signal,
          onStep: (s) => setStatusMsg(`Iteration ${s.iteration}: ${s.passRate}% — ${s.note}`),
        });
        setResult(res);
        setStatusMsg(`Optimizer finished: ${res.baselinePassRate}% → ${res.bestPassRate}% (${res.status}).`);
      } else {
        const res = await runMultiStagePipelineLoop({
          asset,
          initialInput: tc.input,
          stages: cfg.stages,
          maxIterations: cfg.maxIterations,
          client,
          signal: ctrl.signal,
          onStep: (e) => setStatusMsg(`Stage "${e.stageName}" (${e.attempts} attempt(s)): ${e.passed ? "PASS" : "FAIL"}`),
        });
        setResult(res);
        setStatusMsg(`Pipeline finished: ${res.status} (${res.stagesCompleted}/${res.totalStages} stages).`);
      }
    } catch (err) {
      setStatusMsg(`Loop error: ${(err as Error).message}`);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="panel-stack">
      <div className="sub-panel">
        <div className="section-head">
          <h4>Bounded Custom Loop Pattern</h4>
          {running ? (
            <button className="btn btn-danger btn-sm" type="button" onClick={() => abortRef.current?.abort()}>
              Abort Loop
            </button>
          ) : (
            <button className="btn btn-accent btn-sm" type="button" onClick={runLoop}>
              Run Custom Loop
            </button>
          )}
        </div>

        <div className="tab-pills">
          {(
            [
              ["output-repair", "Output Repair"],
              ["prompt-optimizer", "Prompt Optimizer"],
              ["multi-stage", "Multi-Stage Pipeline"],
            ] as [LoopConfig["pattern"], string][]
          ).map(([pat, label]) => (
            <button
              key={pat}
              type="button"
              className={`pill-btn ${cfg.pattern === pat ? "active" : ""}`}
              onClick={() => updateCfg({ pattern: pat })}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid-2">
          <label className="field">
            <span>Max Iterations Cap (1–5)</span>
            <input
              className="input"
              type="number"
              min={1}
              max={5}
              value={cfg.maxIterations}
              onChange={(e) => updateCfg({ maxIterations: clampIterations(Number(e.target.value)) })}
            />
          </label>
          <label className="field">
            <span>Active Test Case</span>
            <select
              className="input"
              value={selectedCaseIdx}
              onChange={(e) => setSelectedCaseIdx(Number(e.target.value))}
            >
              {asset.testCases.map((tc, i) => (
                <option key={tc.id} value={i}>
                  {tc.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        {statusMsg && <p className="muted">{statusMsg}</p>}
      </div>

      {cfg.pattern === "multi-stage" && (
        <div className="sub-panel">
          <div className="section-head">
            <h4>Custom Pipeline Stages ({cfg.stages.length})</h4>
            <button className="btn btn-sm" type="button" onClick={addStage}>
              + Add Stage
            </button>
          </div>
          {cfg.stages.map((st) => (
            <div key={st.id} className="stage-box">
              <div className="row-gap">
                <input
                  className="input grow"
                  value={st.name}
                  onChange={(e) => updateStage(st.id, { name: e.target.value })}
                />
                <select
                  className="input"
                  value={st.model}
                  onChange={(e) => updateStage(st.id, { model: e.target.value as GeminiModelId })}
                >
                  {GEMINI_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
                <label className="check-inline">
                  <input
                    type="checkbox"
                    checked={st.gateRequired}
                    onChange={(e) => updateStage(st.id, { gateRequired: e.target.checked })}
                  />
                  Gate
                </label>
                <button className="icon-btn danger" type="button" onClick={() => removeStage(st.id)}>
                  &times;
                </button>
              </div>
              <textarea
                className="input"
                rows={2}
                value={st.instruction}
                onChange={(e) => updateStage(st.id, { instruction: e.target.value })}
              />
            </div>
          ))}
        </div>
      )}

      {result && result.pattern === "output-repair" && (
        <div className="sub-panel">
          <div className="section-head">
            <strong>Repair Trace ({result.iterationsRun}/{result.maxIterations})</strong>
            <span className={`pill ${result.status === "passed" ? "pill-pass" : "pill-warn"}`}>
              {result.status.toUpperCase()}
            </span>
          </div>
          {result.trace.map((step) => (
            <details key={step.iteration} className="trace-item" open={step.iteration === result.trace.length}>
              <summary>
                Iteration {step.iteration} — {step.score.passedCount}/{step.score.totalCount} passed ({step.latencyMs}ms)
              </summary>
              {step.repairFeedback && <pre className="code-preview sm">{step.repairFeedback}</pre>}
              <pre className="code-preview sm">{step.outputText}</pre>
            </details>
          ))}
        </div>
      )}

      {result && result.pattern === "prompt-optimizer" && (
        <div className="sub-panel">
          <div className="section-head">
            <strong>
              Optimizer Delta: {result.baselinePassRate}% → {result.bestPassRate}% (
              {result.delta >= 0 ? `+${result.delta}` : result.delta}%)
            </strong>
            {result.delta > 0 && (
              <button
                className="btn btn-primary btn-sm"
                type="button"
                onClick={() => onAdoptOptimizedPrompt(result.bestPrompt)}
              >
                Adopt Best Prompt
              </button>
            )}
          </div>
          {result.trace.map((step) => (
            <details key={step.iteration} className="trace-item">
              <summary>
                Iter {step.iteration} — {step.passRate}% ({step.note})
              </summary>
              <pre className="code-preview sm">{step.candidatePrompt}</pre>
            </details>
          ))}
        </div>
      )}

      {result && result.pattern === "multi-stage" && (
        <div className="sub-panel">
          <div className="section-head">
            <strong>
              Pipeline ({result.stagesCompleted}/{result.totalStages} stages)
            </strong>
            <span className={`pill ${result.status === "completed" ? "pill-pass" : "pill-error"}`}>
              {result.status.toUpperCase()}
            </span>
          </div>
          {result.trace.map((entry) => (
            <details key={entry.stageId} className="trace-item" open>
              <summary>
                {entry.stageName} ({entry.model}) · {entry.attempts} attempt(s) · {entry.passed ? "PASS" : "FAIL"}
              </summary>
              <pre className="code-preview sm">{entry.outputText}</pre>
            </details>
          ))}
        </div>
      )}
    </div>
  );
};
