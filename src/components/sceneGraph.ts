import type { LintReport, LintSeverity } from "../core/linter.ts";
import type { StudioAsset } from "../core/types.ts";

export type EditorSectionKey = "identity" | "scope" | "instructions" | "guardrails" | "schema" | "loops" | "eval";

export interface SceneNode {
  id: string;
  label: string;
  sublabel: string;
  sectionKey: EditorSectionKey;
  kind: "context" | "core" | "stage" | "eval";
  position: [number, number, number];
  health: LintSeverity;
  radius: number;
}

export interface SceneEdge {
  id: string;
  from: string;
  to: string;
  kind: "flow" | "feedback";
}

export interface StudioSceneGraph {
  nodes: SceneNode[];
  edges: SceneEdge[];
  loopPattern: StudioAsset["loopConfig"]["pattern"];
  score: number;
}

function severityFor(report: LintReport, ruleIds: string[]): LintSeverity {
  const matched = report.findings.filter((f) => ruleIds.includes(f.id));
  if (matched.some((f) => f.severity === "error")) return "error";
  if (matched.some((f) => f.severity === "warn")) return "warn";
  return "pass";
}

/**
 * Pure 3D scene graph mapper for the Three.js Context & Loop Canvas.
 * Deterministic and unit-testable in Node without WebGL.
 */
export function buildSceneGraph(asset: StudioAsset, report: LintReport): StudioSceneGraph {
  const nodes: SceneNode[] = [
    {
      id: "node-role",
      label: "Role & Goal",
      sublabel: asset.mode.toUpperCase(),
      sectionKey: "identity",
      kind: "context",
      position: [-3.4, 1.35, 0.3],
      health: asset.objective.trim() ? "pass" : "warn",
      radius: 0.48,
    },
    {
      id: "node-scope",
      label: "Context Scope",
      sublabel: "C01 · Token Discipline",
      sectionKey: "scope",
      kind: "context",
      position: [-3.4, -0.05, 0.7],
      health: severityFor(report, ["C01"]),
      radius: 0.5,
    },
    {
      id: "node-guardrails",
      label: "Guardrails",
      sublabel: "C02 · C03 · C08",
      sectionKey: "guardrails",
      kind: "context",
      position: [-3.4, -1.45, 0.2],
      health: severityFor(report, ["C02", "C03", "C08"]),
      radius: 0.52,
    },
    {
      id: "node-core",
      label: asset.title.slice(0, 22) || "Context Core",
      sublabel: `${asset.defaultModel} · ${report.score}/100`,
      sectionKey: "instructions",
      kind: "core",
      position: [-0.4, 0, 0],
      health: report.hasCriticalBlocker
        ? "error"
        : severityFor(report, ["C05", "C06", "C07"]),
      radius: 0.76,
    },
  ];

  const edges: SceneEdge[] = [
    { id: "e-role-core", from: "node-role", to: "node-core", kind: "flow" },
    { id: "e-scope-core", from: "node-scope", to: "node-core", kind: "flow" },
    { id: "e-guard-core", from: "node-guardrails", to: "node-core", kind: "flow" },
  ];

  const pattern = asset.loopConfig.pattern;

  if (pattern === "multi-stage" && asset.loopConfig.stages.length > 0) {
    const stages = asset.loopConfig.stages.slice(0, 4);
    let prevId = "node-core";
    stages.forEach((st, idx) => {
      const nid = `node-stage-${idx}`;
      const x = 1.9 + idx * 1.45;
      const y = stages.length > 1 ? (idx % 2 === 0 ? 0.55 : -0.55) : 0;
      const z = idx % 2 === 0 ? 0.4 : -0.3;
      nodes.push({
        id: nid,
        label: st.name.slice(0, 18),
        sublabel: `${st.model.replace("gemini-", "g")}${st.gateRequired ? " · GATE" : ""}`,
        sectionKey: "loops",
        kind: "stage",
        position: [x, y, z],
        health: st.gateRequired ? "pass" : "warn",
        radius: 0.46,
      });
      edges.push({ id: `e-${prevId}-${nid}`, from: prevId, to: nid, kind: "flow" });
      if (st.gateRequired) {
        edges.push({ id: `e-fb-${nid}`, from: nid, to: prevId, kind: "feedback" });
      }
      prevId = nid;
    });
  } else {
    const isOptimizer = pattern === "prompt-optimizer";
    nodes.push(
      {
        id: "node-eval",
        label: isOptimizer ? "Eval Suite" : "Assert & Eval",
        sublabel: `${asset.testCases.length} case(s) · C04`,
        sectionKey: "eval",
        kind: "eval",
        position: [2.25, 0.85, 0.45],
        health: severityFor(report, ["C04"]),
        radius: 0.54,
      },
      {
        id: "node-loop",
        label: isOptimizer ? "Prompt Patcher" : "Repair Loop",
        sublabel: `Max ${asset.loopConfig.maxIterations} iter`,
        sectionKey: "loops",
        kind: "stage",
        position: [2.25, -0.95, -0.25],
        health: "pass",
        radius: 0.52,
      }
    );
    edges.push(
      { id: "e-core-eval", from: "node-core", to: "node-eval", kind: "flow" },
      { id: "e-eval-loop", from: "node-eval", to: "node-loop", kind: "flow" },
      { id: "e-loop-back", from: "node-loop", to: "node-core", kind: "feedback" }
    );
  }

  return { nodes, edges, loopPattern: pattern, score: report.score };
}
