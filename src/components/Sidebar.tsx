import React from "react";
import type { AssetMode, StudioAsset } from "../core/types.ts";

interface SidebarProps {
  assets: StudioAsset[];
  activeAssetId: string;
  onSelect: (id: string) => void;
  onCreate: (mode: AssetMode) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onExportWorkspace: () => void;
  onImportWorkspace: (text: string) => void;
}

const MODE_LABELS: Record<AssetMode, string> = {
  "system-prompt": "System",
  skill: "SKILL.md",
  "icm-contract": "ICM",
  "json-schema": "Schema",
};

export const Sidebar: React.FC<SidebarProps> = ({
  assets,
  activeAssetId,
  onSelect,
  onCreate,
  onDuplicate,
  onDelete,
  onExportWorkspace,
  onImportWorkspace,
}) => {
  const fileRef = React.useRef<HTMLInputElement | null>(null);

  return (
    <aside className="sidebar" aria-label="Assets and presets">
      <div className="sidebar-section">
        <div className="section-head">
          <h2>New Context Asset</h2>
        </div>
        <div className="new-grid">
          <button className="btn btn-sm" type="button" onClick={() => onCreate("system-prompt")}>+ System Prompt</button>
          <button className="btn btn-sm" type="button" onClick={() => onCreate("skill")}>+ SKILL.md</button>
          <button className="btn btn-sm" type="button" onClick={() => onCreate("icm-contract")}>+ ICM Contract</button>
          <button className="btn btn-sm" type="button" onClick={() => onCreate("json-schema")}>+ JSON Schema</button>
        </div>
      </div>

      <div className="sidebar-section grow">
        <div className="section-head">
          <h2>Workspace ({assets.length})</h2>
        </div>
        <ul className="asset-list">
          {assets.map((asset) => {
            const active = asset.id === activeAssetId;
            return (
              <li key={asset.id} className={`asset-item ${active ? "active" : ""}`}>
                <button className="asset-select" type="button" onClick={() => onSelect(asset.id)}>
                  <span className="asset-title">{asset.title}</span>
                  <span className="badge">{MODE_LABELS[asset.mode]}</span>
                </button>
                <div className="asset-row-actions">
                  <button className="icon-btn" type="button" title="Duplicate" onClick={() => onDuplicate(asset.id)}>⧉</button>
                  {assets.length > 1 && (
                    <button className="icon-btn danger" type="button" title="Delete" onClick={() => onDelete(asset.id)}>&times;</button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="sidebar-section">
        <div className="row-gap">
          <button className="btn btn-sm grow" type="button" onClick={onExportWorkspace}>Backup JSON</button>
          <button className="btn btn-sm grow" type="button" onClick={() => fileRef.current?.click()}>Restore JSON</button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".json"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            onImportWorkspace(await f.text());
            e.target.value = "";
          }}
        />
      </div>
    </aside>
  );
};
