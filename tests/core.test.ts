import { describe, expect, it } from "vitest";
import {
  evaluateAssertion,
  runEvalMatrix,
  type InteractionRequest,
  type InteractionResponse,
  type InteractionsClient,
} from "../src/core/eval.ts";
import {
  compileSystemInstruction,
  exportAiStudioBundle,
  exportColabNotebook,
  exportIcmContextMd,
  exportJsonSchema,
  exportSkillMd,
} from "../src/core/exporters.ts";
import { lintAsset } from "../src/core/linter.ts";
import {
  runMultiStagePipelineLoop,
  runOutputRepairLoop,
  runPromptOptimizerLoop,
} from "../src/core/loops.ts";
import { buildSceneGraph } from "../src/components/sceneGraph.ts";
import { createBlankAsset, createStarterPresets } from "../src/core/presets.ts";
import {
  createDefaultWorkspace,
  exportWorkspaceJson,
  importWorkspaceJson,
  loadWorkspace,
  saveWorkspace,
  type StorageLike,
} from "../src/core/storage.ts";

function createMemoryStorage(): StorageLike {
  const m = new Map<string, string>();
  return {
    getItem: (k) => (m.has(k) ? m.get(k)! : null),
    setItem: (k, v) => m.set(k, v),
    removeItem: (k) => m.delete(k),
  };
}

function createScriptedClient(handler: (req: InteractionRequest, callIndex: number) => InteractionResponse): InteractionsClient {
  let idx = 0;
  return {
    interactions: {
      create: async (req) => {
        const res = handler(req, idx);
        idx += 1;
        return res;
      },
    },
  };
}

describe("HellaPrompter v0.2 Core Engine", () => {
  it("T-R1-1: StudioAsset schema, starter presets, localStorage, and JSON round-trip across all 4 modes", () => {
    const ws = createDefaultWorkspace();
    expect(ws.assets.length).toBe(4);
    expect(new Set(ws.assets.map((a) => a.mode))).toEqual(
      new Set(["system-prompt", "skill", "icm-contract", "json-schema"])
    );

    const store = createMemoryStorage();
    expect(saveWorkspace(ws, store)).toBe(true);
    const reloaded = loadWorkspace(store);
    expect(reloaded.assets.length).toBe(4);
    expect(reloaded.activeAssetId).toBe(ws.activeAssetId);

    const exported = exportWorkspaceJson(reloaded);
    const reimported = importWorkspaceJson(exported);
    expect(reimported.assets[0].testCases.length).toBeGreaterThan(0);
    expect(() => importWorkspaceJson("{broken")).toThrow(/Invalid workspace JSON/);
  });

  it("T-R2-1: 8-rule 2026 Context-Engineering Linter scores strong, weak, legacy, and secret-leaking assets", () => {
    const presets = createStarterPresets();
    const strongReport = lintAsset(presets[0]);
    expect(strongReport.totalRules).toBe(8);
    expect(strongReport.score).toBe(100);
    expect(strongReport.hasCriticalBlocker).toBe(false);

    const bad = createBlankAsset("system-prompt");
    bad.instructions =
      "Don't use jargon. Think step by step using gemini-1.5-pro and key AIzaSyD1234567890123456789012345";
    const badReport = lintAsset(bad);
    expect(badReport.hasCriticalBlocker).toBe(true);
    expect(badReport.score).toBeLessThanOrEqual(45);
    const byId = Object.fromEntries(badReport.findings.map((f) => [f.id, f.severity]));
    expect(byId.C05).toBe("warn"); // negative framing
    expect(byId.C06).toBe("warn"); // legacy CoT bloat
    expect(byId.C07).toBe("error"); // deprecated gemini-1.5-pro
    expect(byId.C08).toBe("error"); // leaked API key
  });

  it("T-R3-1: all 5 exporters generate valid outputs and Colab .ipynb parses as valid nbformat 4 without secrets", () => {
    const asset = createStarterPresets()[1]; // Spec & Code Reviewer Skill
    const sys = compileSystemInstruction(asset);
    expect(sys).toContain("Context Scope:");

    const skill = exportSkillMd(asset);
    expect(skill).toMatch(/^---\nname: spec-code-reviewer\n/);

    const icm = exportIcmContextMd(asset);
    expect(icm).toContain("## Inputs");
    expect(icm).toContain("## Outputs");
    expect(icm).toContain("## Checkpoint");
    expect(icm).toContain("## Audit");

    const schema = JSON.parse(exportJsonSchema(asset));
    expect(schema.type).toBe("object");
    expect(schema.properties.verdict.enum).toEqual(["PASS", "FAIL", "UNVERIFIED"]);

    const aistudio = exportAiStudioBundle(asset);
    expect(aistudio).toContain("System Instructions");
    expect(aistudio).toContain("Eval Test Cases");

    const nbText = exportColabNotebook(asset);
    const nb = JSON.parse(nbText);
    expect(nb.nbformat).toBe(4);
    expect(nb.cells.length).toBeGreaterThanOrEqual(3);
    expect(nbText).not.toContain("AIza");
    expect(nbText).not.toContain("google-generativeai");
    expect(nbText).toContain("client.interactions.create");
  });

  it("T-R4-1: deterministic assertions and side-by-side model eval matrix score accurately", async () => {
    expect(evaluateAssertion('{"ok":true}', { id: "1", kind: "valid_json", value: "" }).passed).toBe(true);
    expect(evaluateAssertion("not json", { id: "2", kind: "valid_json", value: "" }).passed).toBe(false);
    expect(evaluateAssertion("one two three", { id: "3", kind: "word_count_range", value: "2,4" }).passed).toBe(true);
    expect(evaluateAssertion("hello world", { id: "4", kind: "not_contains", value: "secret" }).passed).toBe(true);

    const asset = createStarterPresets()[3]; // Structured JSON Extractor
    const client = createScriptedClient((req) => {
      if (req.model === "gemini-4-hydrogen") {
        return {
          output_text: JSON.stringify({ project_name: "Pix2Vix", tier: "T1", next_steps: [], uncertainties: [] }),
          usage: { total_tokens: 120 },
        };
      }
      return { output_text: "Not JSON at all", usage: { total_tokens: 40 } };
    });

    const summaries = await runEvalMatrix({
      asset,
      models: ["gemini-3.5-flash-lite", "gemini-4-hydrogen"],
      client,
    });
    expect(summaries[0].avgPassRate).toBe(0);
    expect(summaries[1].avgPassRate).toBe(100);
    expect(summaries[1].totalTokens).toBe(120);
  });

  it("T-R4-2: all 3 bounded custom loops enforce maxIterations, early-stop on pass, abort, and trace", async () => {
    const jsonAsset = createStarterPresets()[3];

    // 1. Output Repair Loop: fails iter 1, passes iter 2 -> stops early before maxIterations=4
    const repairClient = createScriptedClient((_req, i) => ({
      output_text:
        i === 0
          ? "Here is your answer: Pix2Vix T1 (not valid json)"
          : JSON.stringify({ project_name: "Pix2Vix", tier: "T1", next_steps: ["test"], uncertainties: [] }),
      usage: { total_tokens: 80 },
    }));
    const repairRes = await runOutputRepairLoop({
      asset: jsonAsset,
      testCase: jsonAsset.testCases[0],
      model: "gemini-4-hydrogen",
      maxIterations: 4,
      client: repairClient,
    });
    expect(repairRes.status).toBe("passed");
    expect(repairRes.iterationsRun).toBe(2);
    expect(repairRes.trace[1].repairFeedback).toContain("valid_json");

    // 1b. Output Repair Loop respects AbortSignal
    const abortCtrl = new AbortController();
    abortCtrl.abort();
    const abortedRes = await runOutputRepairLoop({
      asset: jsonAsset,
      testCase: jsonAsset.testCases[0],
      model: "gemini-4-hydrogen",
      maxIterations: 3,
      client: repairClient,
      signal: abortCtrl.signal,
    });
    expect(abortedRes.status).toBe("aborted");
    expect(abortedRes.iterationsRun).toBe(0);

    // 2. Eval-Driven Prompt Optimizer Loop: baseline fails (0%), optimizer proposes fix, re-eval passes (100%)
    const optClient = createScriptedClient((req, i) => {
      if (i === 0) return { output_text: "broken output" }; // baseline eval
      if (i === 1) return { output_text: "Strict JSON ONLY prompt revision." }; // optimizer call
      expect(req.system_instruction).toContain("Strict JSON ONLY");
      return { output_text: JSON.stringify({ project_name: "Pix2Vix", tier: "T1" }) }; // candidate eval
    });
    const optRes = await runPromptOptimizerLoop({
      asset: jsonAsset,
      model: "gemini-4-hydrogen",
      maxIterations: 2,
      targetPassRate: 100,
      client: optClient,
    });
    expect(optRes.status).toBe("target-reached");
    expect(optRes.baselinePassRate).toBe(0);
    expect(optRes.bestPassRate).toBe(100);
    expect(optRes.delta).toBe(100);
    expect(optRes.trace[1].accepted).toBe(true);

    // 3. Multi-Stage Pipeline Loop: passes stage 1, fails gated stage 2 after maxIterations=2 retries
    const icmAsset = createStarterPresets()[2];
    const pipeClient = createScriptedClient((req) => {
      if (req.system_instruction?.includes("Extract & Cite")) {
        return { output_text: "## Key Findings\n- Static SPA is $0." };
      }
      return { output_text: "Missing required stage 2 headings" };
    });
    const pipeRes = await runMultiStagePipelineLoop({
      asset: icmAsset,
      initialInput: icmAsset.testCases[0].input,
      maxIterations: 2,
      client: pipeClient,
    });
    expect(pipeRes.status).toBe("gate-failed");
    expect(pipeRes.trace[0].passed).toBe(true);
    expect(pipeRes.trace[1].passed).toBe(false);
    expect(pipeRes.trace[1].attempts).toBe(2);
  });

  it("T-R5-1b: Three.js 3D scene graph maps context nodes, health colors, and loop topologies accurately", () => {
    const presets = createStarterPresets();
    const repairGraph = buildSceneGraph(presets[0], lintAsset(presets[0]));
    expect(repairGraph.nodes.length).toBe(6);
    expect(repairGraph.edges.some((e) => e.kind === "feedback")).toBe(true);

    const multiStageGraph = buildSceneGraph(presets[2], lintAsset(presets[2]));
    expect(multiStageGraph.loopPattern).toBe("multi-stage");
    expect(multiStageGraph.nodes.filter((n) => n.kind === "stage").length).toBe(2);
  });
});
