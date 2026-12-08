import React from "react";
import { EditorPane } from "./components/EditorPane.tsx";
import { EvalPanel } from "./components/EvalPanel.tsx";
import { ExportPanel } from "./components/ExportPanel.tsx";
import { LinterPanel } from "./components/LinterPanel.tsx";
import { LoopPanel } from "./components/LoopPanel.tsx";
import { Sidebar } from "./components/Sidebar.tsx";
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

type RightTab = "lint" | "export" | "eval" | "loop";

export const App: React.FC = () => {
  const [workspace, setWorkspace] = React.useState<WorkspaceState>(() =>
    loadWorkspace(typeof localStorage !== "undefined" ? localStorage : null)
  );
  const [rightTab, setRightTab] = React.useState<RightTab>("lint");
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

  const handleCreate = (mode: AssetMode) => {
    const next = createBlankAsset(mode);
    setWorkspace((prev) => ({
      ...prev,
      activeAssetId: next.id,
      assets: [next, ...prev.assets],
    }));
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
      notify(`Restored ${next.assets.length} assets.`);
    } catch (err) {
      notify(`Import failed: ${(err as Error).message}`);
    }
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">HP</div>
          <div>
            <h1>HellaPrompter</h1>
            <p className="subtitle">Context, Eval &amp; Looping Studio · v0.2</p>
          </div>
        </div>

        <div className="topbar-right">
          <label className="key-box" title="Stored only in browser sessionStorage; sent directly to Google Gemini API">
            <span className="muted">BYOK Gemini Key</span>
            <input
              className="input key-input"
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="Paste GEMINI_API_KEY (optional)"
              autoComplete="off"
            />
          </label>
          <span className={`pill ${lintReport.hasCriticalBlocker ? "pill-error" : lintReport.score >= 85 ? "pill-pass" : "pill-warn"}`}>
            Lint {lintReport.score}/100
          </span>
          <button
            className="btn btn-sm"
            type="button"
            onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
            title="Toggle theme"
          >
            {theme === "dark" ? "☀ Light" : "☾ Dark"}
          </button>
        </div>
      </header>

      {toast && <div className="toast-bar" role="status">{toast}</div>}

      <div className="studio-grid">
        <Sidebar
          assets={workspace.assets}
          activeAssetId={activeAsset.id}
          onSelect={(id) => setWorkspace((p) => ({ ...p, activeAssetId: id }))}
          onCreate={handleCreate}
          onDuplicate={handleDuplicate}
          onDelete={handleDelete}
          onExportWorkspace={handleExportWorkspace}
          onImportWorkspace={handleImportWorkspace}
        />

        <EditorPane asset={activeAsset} onChange={updateActiveAsset} />

        <aside className="right-rail" aria-label="Linter, Export, Eval, and Loops">
          <div className="rail-tabs">
            {(
              [
                ["lint", `Lint (${lintReport.score})`],
                ["loop", "Loops"],
                ["eval", "Eval"],
                ["export", "Export"],
              ] as [RightTab, string][]
            ).map(([tab, label]) => (
              <button
                key={tab}
                type="button"
                className={`rail-tab ${rightTab === tab ? "active" : ""}`}
                onClick={() => setRightTab(tab)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="rail-body">
            {rightTab === "lint" && <LinterPanel report={lintReport} />}
            {rightTab === "export" && <ExportPanel asset={activeAsset} />}
            {rightTab === "eval" && (
              <EvalPanel asset={activeAsset} apiKey={apiKey} onChange={updateActiveAsset} />
            )}
            {rightTab === "loop" && (
              <LoopPanel
                asset={activeAsset}
                apiKey={apiKey}
                onChange={updateActiveAsset}
                onAdoptOptimizedPrompt={(text) => {
                  updateActiveAsset({ instructions: text });
                  notify("Adopted optimized prompt into Instructions.");
                }}
              />
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
