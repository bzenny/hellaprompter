export type AssetMode = "system-prompt" | "skill" | "icm-contract" | "json-schema";

export type GeminiModelId =
  | "gemini-4-hydrogen"
  | "gemini-4-argon"
  | "gemini-4-neon"
  | "gemini-3.5-flash-lite";

export const GEMINI_MODELS: readonly { id: GeminiModelId; label: string; note: string }[] = [
  { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen", note: "Fast, balanced default" },
  { id: "gemini-4-argon", label: "Gemini 4 Argon", note: "Efficient frontier reasoning" },
  { id: "gemini-4-neon", label: "Gemini 4 Neon", note: "High intelligence, fast end-to-end" },
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite", note: "Lowest-cost high-throughput" },
];

export type AssertionKind =
  | "contains"
  | "not_contains"
  | "regex"
  | "valid_json"
  | "word_count_range";

export interface EvalAssertion {
  id: string;
  kind: AssertionKind;
  value: string; // text, regex pattern, or "min,max" for word_count_range
  label?: string;
}

export interface EvalTestCase {
  id: string;
  name: string;
  input: string;
  assertions: EvalAssertion[];
  rubric?: string;
}

export interface SchemaField {
  id: string;
  name: string;
  type: "string" | "number" | "boolean" | "array" | "object";
  required: boolean;
  description: string;
  enumValues?: string; // comma-separated optional values
}

export interface LoopStageConfig {
  id: string;
  name: string;
  model: GeminiModelId;
  instruction: string;
  assertions: EvalAssertion[];
  gateRequired: boolean;
}

export interface LoopConfig {
  pattern: "output-repair" | "prompt-optimizer" | "multi-stage";
  maxIterations: number; // clamped 1..5
  targetPassRate: number; // 0..100, default 100
  models: GeminiModelId[];
  stages: LoopStageConfig[];
}

export interface StudioAsset {
  id: string;
  title: string;
  slug: string;
  mode: AssetMode;
  description: string;
  audience: "creator" | "builder" | "both";
  defaultModel: GeminiModelId;
  // Core context-engineering fields
  role: string;
  objective: string;
  contextInclude: string;
  contextExclude: string;
  instructions: string;
  hardLimits: string;
  uncertaintyPolicy: string;
  outputContract: string;
  // ICM-specific optional fields
  icmProc?: "AI" | "DS" | "Human" | "AI + Human";
  icmCheckpoint?: string;
  icmAudit?: string[];
  // Structured schema fields
  schemaFields: SchemaField[];
  // Eval & custom loop configuration
  testCases: EvalTestCase[];
  loopConfig: LoopConfig;
  updatedAt: string;
}

export interface WorkspaceState {
  schema: "hellaprompter/v2";
  activeAssetId: string;
  assets: StudioAsset[];
  updatedAt: string;
}
