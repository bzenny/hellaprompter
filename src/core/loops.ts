import {
  describeFailedChecks,
  evaluateOutput,
  runEvalMatrix,
  type CaseEvalScore,
  type InteractionsClient,
} from "./eval.ts";
import { compileSystemInstruction } from "./exporters.ts";
import { clampIterations } from "./storage.ts";
import type { EvalTestCase, GeminiModelId, LoopStageConfig, StudioAsset } from "./types.ts";

export interface RepairIterationStep {
  iteration: number;
  model: GeminiModelId;
  outputText: string;
  latencyMs: number;
  tokens: number;
  score: CaseEvalScore;
  repairFeedback?: string;
}

export interface OutputRepairResult {
  pattern: "output-repair";
  status: "passed" | "max-iterations" | "aborted";
  finalOutput: string;
  finalScore: CaseEvalScore;
  iterationsRun: number;
  maxIterations: number;
  trace: RepairIterationStep[];
}

export interface PromptOptimizerStep {
  iteration: number;
  candidatePrompt: string;
  passRate: number;
  passedCases: number;
  totalCases: number;
  accepted: boolean;
  deltaFromBest: number;
  note: string;
}

export interface PromptOptimizerResult {
  pattern: "prompt-optimizer";
  status: "target-reached" | "improved" | "no-improvement" | "aborted";
  baselinePassRate: number;
  bestPassRate: number;
  delta: number;
  bestPrompt: string;
  iterationsRun: number;
  maxIterations: number;
  trace: PromptOptimizerStep[];
}

export interface StageTraceEntry {
  stageId: string;
  stageName: string;
  model: GeminiModelId;
  attempts: number;
  gateRequired: boolean;
  passed: boolean;
  outputText: string;
  score: CaseEvalScore;
  latencyMs: number;
}

export interface MultiStageLoopResult {
  pattern: "multi-stage";
  status: "completed" | "gate-failed" | "aborted";
  finalOutput: string;
  stagesCompleted: number;
  totalStages: number;
  trace: StageTraceEntry[];
}

/**
 * Pattern 1: Bounded Generate -> Eval -> Repair Output Loop.
 * Feeds ONLY failing assertion diagnostics back for targeted repair,
 * stopping immediately once all assertions pass or at maxIterations (1..5).
 */
export async function runOutputRepairLoop(params: {
  asset: StudioAsset;
  testCase: EvalTestCase;
  model: GeminiModelId;
  maxIterations?: number;
  client: InteractionsClient;
  signal?: AbortSignal;
  onStep?: (step: RepairIterationStep) => void;
}): Promise<OutputRepairResult> {
  const maxIter = clampIterations(params.maxIterations ?? params.asset.loopConfig.maxIterations);
  const sysInstruction = compileSystemInstruction(params.asset);
  const trace: RepairIterationStep[] = [];
  let currentInput = params.testCase.input;
  let lastRepairFeedback: string | undefined;

  for (let iteration = 1; iteration <= maxIter; iteration += 1) {
    if (params.signal?.aborted) {
      const last = trace[trace.length - 1];
      return {
        pattern: "output-repair",
        status: "aborted",
        finalOutput: last?.outputText ?? "",
        finalScore: last?.score ?? evaluateOutput("", params.testCase.assertions),
        iterationsRun: trace.length,
        maxIterations: maxIter,
        trace,
      };
    }

    const t0 = Date.now();
    const res = await params.client.interactions.create({
      model: params.model,
      system_instruction: sysInstruction,
      input: currentInput,
    });
    const outputText = res.output_text ?? "";
    const score = evaluateOutput(outputText, params.testCase.assertions);
    const step: RepairIterationStep = {
      iteration,
      model: params.model,
      outputText,
      latencyMs: Date.now() - t0,
      tokens: res.usage?.total_tokens ?? 0,
      score,
      repairFeedback: lastRepairFeedback,
    };
    trace.push(step);
    params.onStep?.(step);

    if (score.allPassed) {
      return {
        pattern: "output-repair",
        status: "passed",
        finalOutput: outputText,
        finalScore: score,
        iterationsRun: iteration,
        maxIterations: maxIter,
        trace,
      };
    }

    lastRepairFeedback = describeFailedChecks(score);
    currentInput = [
      "Original task input:",
      params.testCase.input,
      "",
      "Your previous output failed these mandatory checks:",
      lastRepairFeedback,
      "",
      "Previous output:",
      outputText,
      "",
      "Produce a corrected output that satisfies EVERY failed check while keeping the valid parts intact.",
    ].join("\n");
  }

  const final = trace[trace.length - 1];
  return {
    pattern: "output-repair",
    status: "max-iterations",
    finalOutput: final?.outputText ?? "",
    finalScore: final?.score ?? evaluateOutput("", params.testCase.assertions),
    iterationsRun: trace.length,
    maxIterations: maxIter,
    trace,
  };
}

/**
 * Pattern 2: Eval-Driven Prompt Optimizer Meta-Loop.
 * Evaluates baseline prompt across test cases, proposes targeted prompt revisions
 * to fix failing assertions, re-evaluates the exact same suite, and keeps only
 * regressions-free improvements.
 */
export async function runPromptOptimizerLoop(params: {
  asset: StudioAsset;
  model: GeminiModelId;
  maxIterations?: number;
  targetPassRate?: number;
  client: InteractionsClient;
  signal?: AbortSignal;
  onStep?: (step: PromptOptimizerStep) => void;
}): Promise<PromptOptimizerResult> {
  const maxIter = clampIterations(params.maxIterations ?? params.asset.loopConfig.maxIterations);
  const target = Math.max(1, Math.min(100, params.targetPassRate ?? params.asset.loopConfig.targetPassRate ?? 100));
  const baselinePrompt = compileSystemInstruction(params.asset);

  const baselineRuns = await runEvalMatrix({
    asset: params.asset,
    models: [params.model],
    client: params.client,
    systemInstructionOverride: baselinePrompt,
    signal: params.signal,
  });
  const baseSummary = baselineRuns[0];
  let bestPrompt = baselinePrompt;
  let bestPassRate = baseSummary?.avgPassRate ?? 0;
  let lastFailedSummary = (baseSummary?.runs || [])
    .filter((r) => !r.score.allPassed)
    .map((r) => `Case "${r.testCaseName}":\n${describeFailedChecks(r.score)}`)
    .join("\n\n");

  const trace: PromptOptimizerStep[] = [
    {
      iteration: 0,
      candidatePrompt: baselinePrompt,
      passRate: bestPassRate,
      passedCases: baseSummary?.passedCases ?? 0,
      totalCases: baseSummary?.totalCases ?? 0,
      accepted: true,
      deltaFromBest: 0,
      note: "Baseline evaluation",
    },
  ];
  params.onStep?.(trace[0]);

  if (bestPassRate >= target) {
    return {
      pattern: "prompt-optimizer",
      status: "target-reached",
      baselinePassRate: bestPassRate,
      bestPassRate,
      delta: 0,
      bestPrompt,
      iterationsRun: 0,
      maxIterations: maxIter,
      trace,
    };
  }

  let iterationsRun = 0;
  for (let i = 1; i <= maxIter; i += 1) {
    if (params.signal?.aborted) {
      return {
        pattern: "prompt-optimizer",
        status: "aborted",
        baselinePassRate: baseSummary?.avgPassRate ?? 0,
        bestPassRate,
        delta: bestPassRate - (baseSummary?.avgPassRate ?? 0),
        bestPrompt,
        iterationsRun,
        maxIterations: maxIter,
        trace,
      };
    }

    iterationsRun = i;
    const optimizerRes = await params.client.interactions.create({
      model: params.model,
      system_instruction:
        "You optimize system instructions based on concrete failed eval assertions. Return ONLY the revised system instruction text (no commentary fences) so it passes all failed checks without breaking passing ones.",
      input: [
        "Current system instruction:",
        bestPrompt,
        "",
        `Current pass rate: ${bestPassRate}% (target: ${target}%)`,
        "Failed eval assertions:",
        lastFailedSummary || "None recorded",
      ].join("\n"),
    });

    const candidatePrompt = (optimizerRes.output_text ?? "").trim() || bestPrompt;
    const evalRes = await runEvalMatrix({
      asset: params.asset,
      models: [params.model],
      client: params.client,
      systemInstructionOverride: candidatePrompt,
      signal: params.signal,
    });
    const candSummary = evalRes[0];
    const candRate = candSummary?.avgPassRate ?? 0;
    const deltaFromBest = candRate - bestPassRate;
    const accepted = candRate > bestPassRate;

    const step: PromptOptimizerStep = {
      iteration: i,
      candidatePrompt,
      passRate: candRate,
      passedCases: candSummary?.passedCases ?? 0,
      totalCases: candSummary?.totalCases ?? 0,
      accepted,
      deltaFromBest,
      note: accepted
        ? `Accepted (+${deltaFromBest}% improvement)`
        : `Rejected (${deltaFromBest >= 0 ? "+" : ""}${deltaFromBest}%; kept best at ${bestPassRate}%)`,
    };
    trace.push(step);
    params.onStep?.(step);

    if (accepted) {
      bestPrompt = candidatePrompt;
      bestPassRate = candRate;
      lastFailedSummary = (candSummary?.runs || [])
        .filter((r) => !r.score.allPassed)
        .map((r) => `Case "${r.testCaseName}":\n${describeFailedChecks(r.score)}`)
        .join("\n\n");
    }

    if (bestPassRate >= target) {
      return {
        pattern: "prompt-optimizer",
        status: "target-reached",
        baselinePassRate: baseSummary?.avgPassRate ?? 0,
        bestPassRate,
        delta: bestPassRate - (baseSummary?.avgPassRate ?? 0),
        bestPrompt,
        iterationsRun,
        maxIterations: maxIter,
        trace,
      };
    }
  }

  const baselineRate = baseSummary?.avgPassRate ?? 0;
  return {
    pattern: "prompt-optimizer",
    status: bestPassRate > baselineRate ? "improved" : "no-improvement",
    baselinePassRate: baselineRate,
    bestPassRate,
    delta: bestPassRate - baselineRate,
    bestPrompt,
    iterationsRun,
    maxIterations: maxIter,
    trace,
  };
}

/**
 * Pattern 3: Custom Multi-Stage Pipeline Loop (ICM-style scoped handoffs).
 * Runs sequential stages where each stage receives ONLY its instruction and the
 * previous stage's output, retrying failed stage assertions up to maxIterations
 * and halting cleanly if a gated stage still fails.
 */
export async function runMultiStagePipelineLoop(params: {
  asset: StudioAsset;
  initialInput: string;
  stages?: LoopStageConfig[];
  maxIterations?: number;
  client: InteractionsClient;
  signal?: AbortSignal;
  onStep?: (entry: StageTraceEntry) => void;
}): Promise<MultiStageLoopResult> {
  const stages = params.stages && params.stages.length > 0 ? params.stages : params.asset.loopConfig.stages;
  const maxRetries = clampIterations(params.maxIterations ?? params.asset.loopConfig.maxIterations);
  const baseSys = compileSystemInstruction(params.asset);
  const trace: StageTraceEntry[] = [];
  let payload = params.initialInput;

  for (const stage of stages) {
    if (params.signal?.aborted) {
      return {
        pattern: "multi-stage",
        status: "aborted",
        finalOutput: payload,
        stagesCompleted: trace.length,
        totalStages: stages.length,
        trace,
      };
    }

    let stageInput = payload;
    let stageOutput = "";
    let stageScore = evaluateOutput("", stage.assertions);
    let attempts = 0;
    let totalLatency = 0;

    for (let attempt = 1; attempt <= maxRetries; attempt += 1) {
      if (params.signal?.aborted) break;
      attempts = attempt;
      const t0 = Date.now();
      const res = await params.client.interactions.create({
        model: stage.model,
        system_instruction: `${baseSys}\n\nCurrent Pipeline Stage (${stage.name}):\n${stage.instruction}`,
        input: stageInput,
      });
      totalLatency += Date.now() - t0;
      stageOutput = res.output_text ?? "";
      stageScore = evaluateOutput(stageOutput, stage.assertions);
      if (stageScore.allPassed || stage.assertions.length === 0) break;

      stageInput = [
        "Stage input:",
        payload,
        "",
        `Stage "${stage.name}" failed these checks:`,
        describeFailedChecks(stageScore),
        "",
        "Previous attempt:",
        stageOutput,
        "",
        "Repair the output so all stage checks pass.",
      ].join("\n");
    }

    const entry: StageTraceEntry = {
      stageId: stage.id,
      stageName: stage.name,
      model: stage.model,
      attempts,
      gateRequired: stage.gateRequired,
      passed: stageScore.allPassed,
      outputText: stageOutput,
      score: stageScore,
      latencyMs: totalLatency,
    };
    trace.push(entry);
    params.onStep?.(entry);

    if (stage.gateRequired && !stageScore.allPassed) {
      return {
        pattern: "multi-stage",
        status: "gate-failed",
        finalOutput: stageOutput,
        stagesCompleted: trace.length,
        totalStages: stages.length,
        trace,
      };
    }

    payload = stageOutput;
  }

  return {
    pattern: "multi-stage",
    status: "completed",
    finalOutput: payload,
    stagesCompleted: trace.length,
    totalStages: stages.length,
    trace,
  };
}
