import React from "react";
import { createBrowserGenAIClient, runEvalMatrix, type ModelSummary } from "../core/eval.ts";
import {
  GEMINI_MODELS,
  type AssertionKind,
  type EvalAssertion,
  type EvalTestCase,
  type GeminiModelId,
  type StudioAsset,
} from "../core/types.ts";

interface EvalPanelProps {
  asset: StudioAsset;
  apiKey: string;
  onChange: (patch: Partial<StudioAsset>) => void;
}

export const EvalPanel: React.FC<EvalPanelProps> = ({ asset, apiKey, onChange }) => {
  const [running, setRunning] = React.useState(false);
  const [statusMsg, setStatusMsg] = React.useState("");
  const [summaries, setSummaries] = React.useState<ModelSummary[]>([]);
  const abortRef = React.useRef<AbortController | null>(null);

  const selectedModels = asset.loopConfig.models;

  const toggleModel = (id: GeminiModelId) => {
    const exists = selectedModels.includes(id);
    const next = exists ? selectedModels.filter((m) => m !== id) : [...selectedModels, id];
    if (next.length === 0) return;
    onChange({ loopConfig: { ...asset.loopConfig, models: next } });
  };

  const addTestCase = () => {
    const next: EvalTestCase = {
      id: `tc-${Date.now().toString(36)}`,
      name: `Case ${asset.testCases.length + 1}`,
      input: "<input>\nPaste sample input here\n</input>",
      assertions: [{ id: `a-${Date.now().toString(36)}`, kind: "contains", value: "" }],
    };
    onChange({ testCases: [...asset.testCases, next] });
  };

  const updateCase = (id: string, patch: Partial<EvalTestCase>) => {
    onChange({ testCases: asset.testCases.map((tc) => (tc.id === id ? { ...tc, ...patch } : tc)) });
  };

  const deleteCase = (id: string) => {
    onChange({ testCases: asset.testCases.filter((tc) => tc.id !== id) });
  };

  const addAssertion = (caseId: string) => {
    const tc = asset.testCases.find((c) => c.id === caseId);
    if (!tc) return;
    const next: EvalAssertion = {
      id: `a-${Date.now().toString(36)}`,
      kind: "contains",
      value: "",
    };
    updateCase(caseId, { assertions: [...tc.assertions, next] });
  };

  const updateAssertion = (caseId: string, aId: string, patch: Partial<EvalAssertion>) => {
    const tc = asset.testCases.find((c) => c.id === caseId);
    if (!tc) return;
    updateCase(caseId, {
      assertions: tc.assertions.map((a) => (a.id === aId ? { ...a, ...patch } : a)),
    });
  };

  const removeAssertion = (caseId: string, aId: string) => {
    const tc = asset.testCases.find((c) => c.id === caseId);
    if (!tc) return;
    updateCase(caseId, { assertions: tc.assertions.filter((a) => a.id !== aId) });
  };

  const runMatrix = async () => {
    if (!apiKey.trim()) {
      setStatusMsg("Enter your BYOK Gemini API key in the top bar first.");
      return;
    }
    if (asset.testCases.length === 0) {
      setStatusMsg("Add at least one test case first.");
      return;
    }
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setRunning(true);
    setStatusMsg("Starting side-by-side eval…");
    try {
      const client = createBrowserGenAIClient(apiKey);
      const res = await runEvalMatrix({
        asset,
        models: selectedModels,
        client,
        signal: ctrl.signal,
        onProgress: setStatusMsg,
      });
      setSummaries(res);
      setStatusMsg("Eval matrix complete.");
    } catch (err) {
      setStatusMsg(`Error: ${(err as Error).message}`);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="panel-stack">
      <div className="sub-panel">
        <div className="section-head">
          <h4>Models to Benchmark</h4>
          <div className="row-gap">
            {running ? (
              <button className="btn btn-danger btn-sm" type="button" onClick={() => abortRef.current?.abort()}>
                Abort
              </button>
            ) : (
              <button className="btn btn-primary btn-sm" type="button" onClick={runMatrix}>
                Run Eval Matrix
              </button>
            )}
          </div>
        </div>
        <div className="tab-pills">
          {GEMINI_MODELS.map((m) => (
            <button
              key={m.id}
              type="button"
              className={`pill-btn ${selectedModels.includes(m.id) ? "active" : ""}`}
              onClick={() => toggleModel(m.id)}
            >
              {m.label}
            </button>
          ))}
        </div>
        {statusMsg && <p className="muted">{statusMsg}</p>}
      </div>

      {summaries.length > 0 && (
        <div className="eval-summary-grid">
          {summaries.map((s) => (
            <div key={s.model} className="sub-panel">
              <div className="section-head">
                <strong>{s.model}</strong>
                <span className={`pill ${s.avgPassRate === 100 ? "pill-pass" : "pill-warn"}`}>
                  {s.avgPassRate}% pass
                </span>
              </div>
              <p className="muted">
                {s.passedCases}/{s.totalCases} cases · {s.avgLatencyMs}ms avg · {s.totalTokens} tokens
              </p>
              {s.runs.map((r) => (
                <details key={r.testCaseId} className="trace-item">
                  <summary>
                    {r.testCaseName} — {r.error ? "ERROR" : `${r.score.passedCount}/${r.score.totalCount}`} ({r.latencyMs}ms)
                  </summary>
                  {r.error ? (
                    <p className="err-text">{r.error}</p>
                  ) : (
                    <>
                      <ul className="check-list">
                        {r.score.results.map((c) => (
                          <li key={c.assertionId} className={c.passed ? "ok-text" : "err-text"}>
                            {c.passed ? "✓" : "✗"} {c.label}: {c.detail}
                          </li>
                        ))}
                      </ul>
                      <pre className="code-preview sm">{r.outputText}</pre>
                    </>
                  )}
                </details>
              ))}
            </div>
          ))}
        </div>
      )}

      <div className="section-head">
        <h4>Test Cases ({asset.testCases.length})</h4>
        <button className="btn btn-sm" type="button" onClick={addTestCase}>
          + Add Test Case
        </button>
      </div>

      {asset.testCases.map((tc) => (
        <div key={tc.id} className="sub-panel">
          <div className="row-gap">
            <input
              className="input grow"
              value={tc.name}
              onChange={(e) => updateCase(tc.id, { name: e.target.value })}
              placeholder="Test case name"
            />
            <button className="icon-btn danger" type="button" onClick={() => deleteCase(tc.id)}>
              &times;
            </button>
          </div>
          <textarea
            className="input mono"
            rows={3}
            value={tc.input}
            onChange={(e) => updateCase(tc.id, { input: e.target.value })}
            placeholder="Input payload for this test case"
          />
          <div className="section-head">
            <span className="muted">Assertions ({tc.assertions.length})</span>
            <button className="btn btn-sm" type="button" onClick={() => addAssertion(tc.id)}>
              + Assertion
            </button>
          </div>
          {tc.assertions.map((a) => (
            <div key={a.id} className="assertion-row">
              <select
                className="input"
                value={a.kind}
                onChange={(e) => updateAssertion(tc.id, a.id, { kind: e.target.value as AssertionKind })}
              >
                <option value="contains">contains</option>
                <option value="not_contains">not_contains</option>
                <option value="regex">regex</option>
                <option value="valid_json">valid_json</option>
                <option value="word_count_range">word_count (min,max)</option>
              </select>
              <input
                className="input"
                value={a.value}
                disabled={a.kind === "valid_json"}
                placeholder={a.kind === "word_count_range" ? "100,400" : "value / regex"}
                onChange={(e) => updateAssertion(tc.id, a.id, { value: e.target.value })}
              />
              <button className="icon-btn danger" type="button" onClick={() => removeAssertion(tc.id, a.id)}>
                &times;
              </button>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
};
