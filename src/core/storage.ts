import { createStarterPresets } from "./presets.ts";
import type { StudioAsset, WorkspaceState } from "./types.ts";

export const WORKSPACE_STORAGE_KEY = "hellaprompter.v2.workspace";
export const THEME_STORAGE_KEY = "hellaprompter.v2.theme";
export const API_KEY_SESSION_KEY = "hellaprompter.v2.gemini_api_key";

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function slugify(text: string, fallback = "context-asset"): string {
  const s = String(text || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 56);
  return s || fallback;
}

export function clampIterations(n: number): number {
  if (!Number.isFinite(n)) return 3;
  return Math.max(1, Math.min(5, Math.round(n)));
}

export function createDefaultWorkspace(): WorkspaceState {
  const assets = createStarterPresets();
  return {
    schema: "hellaprompter/v2",
    activeAssetId: assets[0].id,
    assets,
    updatedAt: new Date().toISOString(),
  };
}

export function normalizeWorkspace(raw: unknown): WorkspaceState {
  if (!raw || typeof raw !== "object") return createDefaultWorkspace();
  const obj = raw as Partial<WorkspaceState>;
  const assets = Array.isArray(obj.assets) && obj.assets.length > 0 ? obj.assets : createStarterPresets();
  const cleanAssets: StudioAsset[] = assets.map((a) => ({
    ...a,
    slug: slugify(a.slug || a.title),
    loopConfig: {
      pattern: a.loopConfig?.pattern || "output-repair",
      maxIterations: clampIterations(a.loopConfig?.maxIterations ?? 3),
      targetPassRate: Math.max(1, Math.min(100, Math.round(a.loopConfig?.targetPassRate ?? 100))),
      models: Array.isArray(a.loopConfig?.models) && a.loopConfig.models.length ? a.loopConfig.models : [a.defaultModel || "gemini-4-hydrogen"],
      stages: Array.isArray(a.loopConfig?.stages) ? a.loopConfig.stages : [],
    },
    schemaFields: Array.isArray(a.schemaFields) ? a.schemaFields : [],
    testCases: Array.isArray(a.testCases) ? a.testCases : [],
  }));
  const activeExists = cleanAssets.some((a) => a.id === obj.activeAssetId);
  return {
    schema: "hellaprompter/v2",
    activeAssetId: activeExists ? (obj.activeAssetId as string) : cleanAssets[0].id,
    assets: cleanAssets,
    updatedAt: obj.updatedAt || new Date().toISOString(),
  };
}

export function saveWorkspace(state: WorkspaceState, storage?: StorageLike | null): boolean {
  if (!storage) return false;
  storage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify({ ...state, updatedAt: new Date().toISOString() }));
  return true;
}

export function loadWorkspace(storage?: StorageLike | null): WorkspaceState {
  if (!storage) return createDefaultWorkspace();
  const raw = storage.getItem(WORKSPACE_STORAGE_KEY);
  if (!raw) return createDefaultWorkspace();
  try {
    return normalizeWorkspace(JSON.parse(raw));
  } catch {
    return createDefaultWorkspace();
  }
}

export function exportWorkspaceJson(state: WorkspaceState): string {
  return JSON.stringify(
    {
      schema: "hellaprompter/v2",
      exportedAt: new Date().toISOString(),
      activeAssetId: state.activeAssetId,
      assets: state.assets,
    },
    null,
    2
  );
}

export function importWorkspaceJson(jsonText: string): WorkspaceState {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    throw new Error(`Invalid workspace JSON: ${(err as Error).message}`);
  }
  if (!parsed || typeof parsed !== "object" || !Array.isArray((parsed as Partial<WorkspaceState>).assets)) {
    throw new Error("Expected a HellaPrompter v2 workspace JSON with an 'assets' array.");
  }
  return normalizeWorkspace(parsed);
}
