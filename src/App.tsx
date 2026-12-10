import React from "react";
import { EditorPane } from "./components/EditorPane.tsx";
import { EvalPanel } from "./components/EvalPanel.tsx";
import { ExportPanel } from "./components/ExportPanel.tsx";
import { LinterPanel } from "./components/LinterPanel.tsx";
import { LoopPanel } from "./components/LoopPanel.tsx";
import type { EditorSectionKey } from "./components/sceneGraph.ts";
import { Sidebar } from "./components/Sidebar.tsx";
import { ThreeCanvas } from "./components/ThreeCanvas.tsx";
import { lintAsset } from "./core/linter.ts";
import { createBlankAsset } from "./core/presets.ts";
import {
  API_KEY_SESSION_KEY,
  THEME_STORAGE_KEY,
  exportWorkspaceJson,
  importWorkspaceJson,
  loadWorkspace,
  saveWorkspace,
  slugify,
} from "./core/storage.ts";
import type { AssetMode, StudioAsset, WorkspaceState } from "./core/types.ts";

type StageTab = "canvas" | "loop" | "eval" | "lint" | "export";

export const App: React.FC = () => {
  const [workspace, setWorkspace] = React.useState<WorkspaceState>(() =>
    loadWorkspace(typeof localStorage !== "undefined" ? localStorage : null)
  );
  const [stageTab, setStageTab] = React.useState<StageTab>("canvas");
  const [focusedSection, setFocusedSection] = React.useState<EditorSectionKey>("instructions");
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [theme, setTheme] = React.useState<"dark" | "light">(() => {
    const saved = typeof localStorage !== "undefined" ? localStorage.getItem(THEME_STORAGE_KEY) : null;
    return saved === "light" ? "light" : "dark";
  });
  const [apiKey, setApiKey] = React.useState<string>(() =>
    typeof sessionStorage !== "undefined" ? sessionStorage.getItem(API_KEY_SESSION_KEY) || "" : ""
  );
  const [toast, setToast] = React.useState("");

  React.useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [theme]);

  React.useEffect(() => {
    saveWorkspace(workspace, localStorage);
  }, [workspace]);

  React.useEffect(() => {
    if (apiKey) sessionStorage.setItem(API_KEY_SESSION_KEY, apiKey);
    else sessionStorage.removeItem(API_KEY_SESSION_KEY);
  }, [apiKey]);

  const activeAsset =
    workspace.assets.find((a) => a.id === workspace.activeAssetId) || workspace.assets[0];

  const lintReport = React.useMemo(() => lintAsset(activeAsset), [activeAsset]);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2800);
  };

  const updateActiveAsset = (patch: Partial<StudioAsset>) => {
    setWorkspace((prev) => ({
      ...prev,
      assets: prev.assets.map((a) =>
        a.id === activeAsset.id
          ? {
              ...a,
              ...patch,
              slug: patch.title ? slugify(patch.title, a.slug) : a.slug,
              updatedAt: new Date().toISOString(),
            }
          : a
      ),
    }));
  };

  const handleFocusSection = React.useCallback((section: EditorSectionKey) => {
    if (section === "loops") {
      setStageTab("loop");
      return;
    }
    if (section === "eval") {
      setStageTab("eval");
      return;
    }
    setFocusedSection(section);
  }, []);

  const handleCreate = (mode: AssetMode) => {
    const next = createBlankAsset(mode);
    setWorkspace((prev) => ({
      ...prev,
      activeAssetId: next.id,
      assets: [next, ...prev.assets],
    }));
    setDrawerOpen(false);
    setFocusedSection("identity");
    notify(`Created new ${mode} asset.`);
  };

  const handleDuplicate = (id: string) => {
    const src = workspace.assets.find((a) => a.id === id);
    if (!src) return;
    const copy: StudioAsset = {
      ...structuredClone(src),
      id: `asset-${Date.now().toString(36)}`,
      title: `${src.title} (Copy)`,
      slug: slugify(`${src.slug}-copy`),
      updatedAt: new Date().toISOString(),
    };
    setWorkspace((prev) => ({
      ...prev,
      activeAssetId: copy.id,
      assets: [copy, ...prev.assets],
    }));
    notify("Asset duplicated.");
  };

  const handleDelete = (id: string) => {
    setWorkspace((prev) => {
      const remaining = prev.assets.filter((a) => a.id !== id);
      if (remaining.length === 0) return prev;
      return {
        ...prev,
        activeAssetId: prev.activeAssetId === id ? remaining[0].id : prev.activeAssetId,
        assets: remaining,
      };
    });
    notify("Asset removed.");
  };

  const handleExportWorkspace = () => {
    const blob = new Blob([exportWorkspaceJson(workspace)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "hellaprompter-workspace-v2.json";
    a.click();
    URL.revokeObjectURL(url);
    notify("Exported workspace JSON.");
  };

  const handleImportWorkspace = (text: string) => {
    try {
      const next = importWorkspaceJson(text);
      setWorkspace(next);
      setDrawerOpen(false);
      notify(`Restored ${next.assets.length} assets.`);
    } catch (err) {
      notify(`Import failed: ${(err as Error).message}`);
    }
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <button
            className="btn btn-sm glass-trigger"
            type="button"
            onClick={() => setDrawerOpen((v) => !v)}
            aria-expanded={drawerOpen}
            title="Open workspace assets & presets"
          >
            ☰ Projects ({workspace.assets.length})
          </button>
          <div className="brand-mark">HP</div>
          <div>
            <h1>HellaPrompter</h1>
            <p className="subtitle">Context, Eval &amp; Looping Studio · 3D Spatial Canvas</p>
          </div>
        </div>

        <div className="topbar-center">
          <select
            className="input asset-switcher"
            aria-label="Switch active context asset"
            value={activeAsset.id}
            onChange={(e) => setWorkspace((p) => ({ ...p, activeAssetId: e.target.value }))}
          >
            {workspace.assets.map((a) => (
              <option key={a.id} value={a.id}>
                {a.title} ({a.mode})
              </option>
            ))}
          </select>
        </div>

        <div className="topbar-right">
          <label className="key-box" title="Stored only in browser sessionStorage; sent directly to Google Gemini API">
            <input
              className="input key-input"
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="BYOK GEMINI_API_KEY"
              autoComplete="off"
            />
          </label>
          <button
            type="button"
            className={`pill pill-clickable ${lintReport.hasCriticalBlocker ? "pill-error" : lintReport.score >= 85 ? "pill-pass" : "pill-warn"}`}
            onClick={() => setStageTab("lint")}
            title="View 8-rule context lint report"
          >
            Lint {lintReport.score}/100
          </button>
          <button
            className="btn btn-sm"
            type="button"
            onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
          >
            {theme === "dark" ? "☀" : "☾"}
          </button>
        </div>
      </header>

      {toast && <div className="toast-bar" role="status">{toast}</div>}

      {drawerOpen && (
        <div className="drawer-backdrop" onClick={() => setDrawerOpen(false)}>
          <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
            <div className="section-head">
              <strong>Workspace &amp; Presets</strong>
              <button className="icon-btn" type="button" onClick={() => setDrawerOpen(false)}>&times;</button>
            </div>
            <Sidebar
              assets={workspace.assets}
              activeAssetId={activeAsset.id}
              onSelect={(id) => {
                setWorkspace((p) => ({ ...p, activeAssetId: id }));
                setDrawerOpen(false);
              }}
              onCreate={handleCreate}
              onDuplicate={handleDuplicate}
              onDelete={handleDelete}
              onExportWorkspace={handleExportWorkspace}
              onImportWorkspace={handleImportWorkspace}
            />
          </div>
        </div>
      )}

      <main className="lovable-split">
        <section className="composer-column" aria-label="Prompt and Context Composer">
          <div className="composer-tabs">
            {(
              [
                ["identity", "1 · Goal"],
                ["scope", "2 · Scope"],
                ["instructions", "3 · Prompt"],
                ["guardrails", "4 · Guardrails"],
                ["schema", `5 · Schema (${activeAsset.schemaFields.length})`],
              ] as [EditorSectionKey, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`pill-btn ${focusedSection === key ? "active" : ""}`}
                onClick={() => setFocusedSection(key)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="composer-scroll">
            <EditorPane
              asset={activeAsset}
              focusedSection={focusedSection}
              onChange={updateActiveAsset}
            />
          </div>

          <div className="action-dock">
            <button className="btn btn-accent btn-sm" type="button" onClick={() => setStageTab("loop")}>
              ⚡ Custom Loops
            </button>
            <button className="btn btn-primary btn-sm" type="button" onClick={() => setStageTab("eval")}>
              ▶ Eval Matrix ({activeAsset.testCases.length})
            </button>
            <button className="btn btn-sm" type="button" onClick={() => setStageTab("export")}>
              ↗ Export SKILL / Colab
            </button>
            <button className="btn btn-sm" type="button" onClick={() => setStageTab("canvas")}>
              ✦ 3D Map
            </button>
          </div>
        </section>

        <section className="stage-column" aria-label="Interactive Live Stage">
          <div className="stage-header">
            <div className="stage-pills">
              {(
                [
                  ["canvas", "✦ 3D Canvas"],
                  ["loop", "⚡ Loops"],
                  ["eval", "▶ Eval"],
                  ["lint", `✓ Lint (${lintReport.score})`],
                  ["export", "↗ Export"],
                ] as [StageTab, string][]
              ).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  className={`stage-pill ${stageTab === tab ? "active" : ""}`}
                  onClick={() => setStageTab(tab)}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="muted stage-meta">{activeAsset.defaultModel} · {activeAsset.mode}</span>
          </div>

          <div className="stage-viewport">
            {stageTab === "canvas" && (
              <ThreeCanvas
                asset={activeAsset}
                lintReport={lintReport}
                theme={theme}
                onFocusSection={handleFocusSection}
              />
            )}
            {stageTab === "lint" && (
              <div className="stage-scroll"><LinterPanel report={lintReport} /></div>
            )}
            {stageTab === "export" && (
              <div className="stage-scroll"><ExportPanel asset={activeAsset} /></div>
            )}
            {stageTab === "eval" && (
              <div className="stage-scroll">
                <EvalPanel asset={activeAsset} apiKey={apiKey} onChange={updateActiveAsset} />
              </div>
            )}
            {stageTab === "loop" && (
              <div className="stage-scroll">
                <LoopPanel
                  asset={activeAsset}
                  apiKey={apiKey}
                  onChange={updateActiveAsset}
                  onAdoptOptimizedPrompt={(text) => {
                    updateActiveAsset({ instructions: text });
                    setFocusedSection("instructions");
                    notify("Adopted optimized prompt into Instructions.");
                  }}
                />
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
};
