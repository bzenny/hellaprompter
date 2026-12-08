import { GoogleGenAI } from "@google/genai";
import { compileSystemInstruction } from "./exporters.ts";
import type { EvalAssertion, EvalTestCase, GeminiModelId, StudioAsset } from "./types.ts";

export interface InteractionRequest {
  model: string;
  input: string;
  system_instruction?: string;
}

export interface InteractionResponse {
  id?: string;
  output_text?: string | null;
  usage?: {
    total_tokens?: number;
  };
}

export interface InteractionsClient {
  interactions: {
    create(req: InteractionRequest): Promise<InteractionResponse>;
  };
}

export interface AssertionResult {
  assertionId: string;
  kind: EvalAssertion["kind"];
  label: string;
  passed: boolean;
  detail: string;
}

export interface CaseEvalScore {
  passedCount: number;
  totalCount: number;
  passRate: number; // 0..100
  allPassed: boolean;
  results: AssertionResult[];
}

export interface ModelCaseRun {
  testCaseId: string;
  testCaseName: string;
  model: GeminiModelId;
  outputText: string;
  latencyMs: number;
  tokens: number;
  score: CaseEvalScore;
  error?: string;
}

export interface ModelSummary {
  model: GeminiModelId;
  avgPassRate: number;
  passedCases: number;
  totalCases: number;
  avgLatencyMs: number;
  totalTokens: number;
  runs: ModelCaseRun[];
}

export function createBrowserGenAIClient(apiKey: string): InteractionsClient {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    throw new Error("A Gemini API key is required to run live evaluations.");
  }
  const sdk = new GoogleGenAI({ apiKey: cleanKey });
  return {
    interactions: {
      create: async (req: InteractionRequest) => {
        const res = await sdk.interactions.create({
          model: req.model,
          input: req.input,
          ...(req.system_instruction ? { system_instruction: req.system_instruction } : {}),
        });
        return {
          id: res.id,
          output_text: res.output_text ?? "",
          usage: res.usage ? { total_tokens: res.usage.total_tokens } : undefined,
        };
      },
    },
  };
}

export function countWords(text: string): number {
  const matches = text.trim().match(/\S+/g);
  return matches ? matches.length : 0;
}

export function evaluateAssertion(outputText: string, assertion: EvalAssertion): AssertionResult {
  const label = assertion.label?.trim() || `${assertion.kind}${assertion.value ? ` (${assertion.value})` : ""}`;
  const text = outputText ?? "";

  switch (assertion.kind) {
    case "contains": {
      const ok = text.includes(assertion.value);
      return {
        assertionId: assertion.id,
        kind: assertion.kind,
        label,
        passed: ok,
        detail: ok ? `Contains "${assertion.value}"` : `Missing expected text "${assertion.value}"`,
      };
    }
    case "not_contains": {
      const ok = !text.includes(assertion.value);
      return {
        assertionId: assertion.id,
        kind: assertion.kind,
        label,
        passed: ok,
        detail: ok ? `Does not contain "${assertion.value}"` : `Found forbidden text "${assertion.value}"`,
      };
    }
    case "regex": {
      try {
        const re = new RegExp(assertion.value, "m");
        const ok = re.test(text);
        return {
          assertionId: assertion.id,
          kind: assertion.kind,
          label,
          passed: ok,
          detail: ok ? `Matched /${assertion.value}/` : `Did not match /${assertion.value}/`,
        };
      } catch (err) {
        return {
          assertionId: assertion.id,
          kind: assertion.kind,
          label,
          passed: false,
          detail: `Invalid regex: ${(err as Error).message}`,
        };
      }
    }
    case "valid_json": {
      try {
        JSON.parse(text.trim());
        return {
          assertionId: assertion.id,
          kind: assertion.kind,
          label,
          passed: true,
          detail: "Parsed cleanly as strict JSON",
        };
      } catch (err) {
        return {
          assertionId: assertion.id,
          kind: assertion.kind,
          label,
          passed: false,
          detail: `Invalid JSON: ${(err as Error).message}`,
        };
      }
    }
    case "word_count_range": {
      const parts = assertion.value.split(",").map((s) => Number(s.trim()));
      const min = Number.isFinite(parts[0]) ? parts[0] : 0;
      const max = Number.isFinite(parts[1]) ? parts[1] : Number.MAX_SAFE_INTEGER;
      const wc = countWords(text);
      const ok = wc >= min && wc <= max;
      return {
        assertionId: assertion.id,
        kind: assertion.kind,
        label,
        passed: ok,
        detail: `${wc} words (expected ${min}..${max})`,
      };
    }
  }
}

export function evaluateOutput(outputText: string, assertions: EvalAssertion[]): CaseEvalScore {
  if (!assertions.length) {
    return { passedCount: 0, totalCount: 0, passRate: 100, allPassed: true, results: [] };
  }
  const results = assertions.map((a) => evaluateAssertion(outputText, a));
  const passedCount = results.filter((r) => r.passed).length;
  const passRate = Math.round((passedCount / results.length) * 100);
  return {
    passedCount,
    totalCount: results.length,
    passRate,
    allPassed: passedCount === results.length,
    results,
  };
}

export async function runEvalMatrix(params: {
  asset: StudioAsset;
  models: GeminiModelId[];
  client: InteractionsClient;
  systemInstructionOverride?: string;
  signal?: AbortSignal;
  onProgress?: (msg: string) => void;
}): Promise<ModelSummary[]> {
  const { asset, models, client, signal, onProgress } = params;
  const systemInstruction = params.systemInstructionOverride ?? compileSystemInstruction(asset);
  const summaries: ModelSummary[] = [];

  for (const model of models) {
    const runs: ModelCaseRun[] = [];
    for (const tc of asset.testCases) {
      if (signal?.aborted) break;
      onProgress?.(`Running ${model} on "${tc.name}"…`);
      const t0 = Date.now();
      try {
        const res = await client.interactions.create({
          model,
          system_instruction: systemInstruction,
          input: tc.input,
        });
        const latencyMs = Date.now() - t0;
        const outputText = res.output_text ?? "";
        const tokens = res.usage?.total_tokens ?? 0;
        const score = evaluateOutput(outputText, tc.assertions);
        runs.push({
          testCaseId: tc.id,
          testCaseName: tc.name,
          model,
          outputText,
          latencyMs,
          tokens,
          score,
        });
      } catch (err) {
        runs.push({
          testCaseId: tc.id,
          testCaseName: tc.name,
          model,
          outputText: "",
          latencyMs: Date.now() - t0,
          tokens: 0,
          score: {
            passedCount: 0,
            totalCount: tc.assertions.length,
            passRate: 0,
            allPassed: false,
            results: [],
          },
          error: (err as Error).message,
        });
      }
    }

    const totalCases = runs.length;
    const passedCases = runs.filter((r) => !r.error && r.score.allPassed).length;
    const avgPassRate = totalCases
      ? Math.round(runs.reduce((acc, r) => acc + r.score.passRate, 0) / totalCases)
      : 0;
    const avgLatencyMs = totalCases
      ? Math.round(runs.reduce((acc, r) => acc + r.latencyMs, 0) / totalCases)
      : 0;
    const totalTokens = runs.reduce((acc, r) => acc + r.tokens, 0);

    summaries.push({
      model,
      avgPassRate,
      passedCases,
      totalCases,
      avgLatencyMs,
      totalTokens,
      runs,
    });
  }

  return summaries;
}

export function describeFailedChecks(score: CaseEvalScore): string {
  return score.results
    .filter((r) => !r.passed)
    .map((r) => `- [${r.kind}] ${r.label}: ${r.detail}`)
    .join("\n");
}

export function evaluateTestCase(outputText: string, tc: EvalTestCase): CaseEvalScore {
  return evaluateOutput(outputText, tc.assertions);
}
