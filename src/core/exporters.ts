import { slugify } from "./storage.ts";
import type { StudioAsset } from "./types.ts";

export function exportJsonSchemaObject(asset: StudioAsset): Record<string, unknown> {
  const properties: Record<string, Record<string, unknown>> = {};
  const required: string[] = [];

  for (const field of asset.schemaFields) {
    const cleanName = field.name.trim();
    if (!cleanName) continue;
    const prop: Record<string, unknown> = {
      type: field.type,
      description: field.description.trim() || cleanName,
    };
    if (field.type === "string" && field.enumValues?.trim()) {
      const vals = field.enumValues
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean);
      if (vals.length) prop.enum = vals;
    }
    if (field.type === "array") {
      prop.items = { type: "string" };
    }
    properties[cleanName] = prop;
    if (field.required) required.push(cleanName);
  }

  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    title: asset.title || "Structured Output",
    type: "object",
    properties,
    required,
    additionalProperties: false,
  };
}

export function exportJsonSchema(asset: StudioAsset): string {
  return JSON.stringify(exportJsonSchemaObject(asset), null, 2) + "\n";
}

export function compileSystemInstruction(asset: StudioAsset): string {
  const parts: string[] = [];
  if (asset.role.trim()) {
    parts.push(`Role: You are ${asset.role.trim()}.`);
  }
  if (asset.objective.trim()) {
    parts.push(`Objective:\n${asset.objective.trim()}`);
  }
  if (asset.contextInclude.trim() || asset.contextExclude.trim()) {
    const scopeLines: string[] = [];
    if (asset.contextInclude.trim()) scopeLines.push(`- Load: ${asset.contextInclude.trim()}`);
    if (asset.contextExclude.trim()) scopeLines.push(`- Exclude: ${asset.contextExclude.trim()}`);
    parts.push(`Context Scope:\n${scopeLines.join("\n")}`);
  }
  if (asset.instructions.trim()) {
    parts.push(`Instructions:\n${asset.instructions.trim()}`);
  }
  if (asset.hardLimits.trim()) {
    parts.push(`Hard Limits:\n${asset.hardLimits.trim()}`);
  }
  if (asset.uncertaintyPolicy.trim()) {
    parts.push(`Uncertainty Policy:\n${asset.uncertaintyPolicy.trim()}`);
  }
  if (asset.outputContract.trim()) {
    parts.push(`Output Contract:\n${asset.outputContract.trim()}`);
  }
  if (asset.mode === "json-schema" && asset.schemaFields.length > 0) {
    parts.push(`Target JSON Schema:\n\`\`\`json\n${exportJsonSchema(asset).trim()}\n\`\`\``);
  }
  return parts.join("\n\n").trim() + "\n";
}

export function exportSkillMd(asset: StudioAsset): string {
  const name = slugify(asset.slug || asset.title, "custom-skill");
  const desc = (asset.description || asset.objective || asset.title).replace(/\s+/g, " ").trim();
  const lines = [
    "---",
    `name: ${name}`,
    `description: ${desc}`,
    "---",
    "",
    `# ${asset.title || name}`,
    "",
    asset.objective.trim() ? `${asset.objective.trim()}\n` : "",
    "## Context Scope",
    asset.contextInclude.trim() ? `- **Load:** ${asset.contextInclude.trim()}` : "- **Load:** Only the files explicitly needed for this task.",
    asset.contextExclude.trim() ? `- **Exclude:** ${asset.contextExclude.trim()}` : "- **Exclude:** Unrelated containers and speculative context.",
    "",
    "## Instructions",
    asset.instructions.trim() || "1. Follow the objective above cleanly.",
    "",
    "## Hard Limits & Uncertainty",
    asset.hardLimits.trim() ? `- **Hard limits:** ${asset.hardLimits.trim()}` : "- **Hard limits:** Never fabricate evidence, files, or tool runs.",
    asset.uncertaintyPolicy.trim() ? `- **Uncertainty:** ${asset.uncertaintyPolicy.trim()}` : "- **Uncertainty:** Flag unknowns explicitly rather than guessing.",
    "",
    "## Output Contract",
    asset.outputContract.trim() || "Return structured Markdown matching the user's request.",
  ];
  if (asset.schemaFields.length > 0) {
    lines.push("", "## Output Schema", "```json", exportJsonSchema(asset).trim(), "```");
  }
  lines.push("");
  return lines.join("\n").replace(/\n{3,}/g, "\n\n");
}

export function exportIcmContextMd(asset: StudioAsset): string {
  const proc = asset.icmProc || "AI + Human";
  const auditItems =
    asset.icmAudit && asset.icmAudit.length > 0
      ? asset.icmAudit
      : [
          "Only scoped inputs listed above were loaded.",
          "Output satisfies the declared contract and assertions.",
          "STATE.md is updated with what happened and what comes next.",
        ];

  return [
    `# Stage — ${asset.title || "Context Stage"}`,
    "",
    `Proc: ${proc}. One job only: ${asset.objective.trim() || asset.description.trim()}`,
    "",
    "## Inputs",
    "| Source | Scope | Policy |",
    "|---|---|---|",
    `| Included context | ${asset.contextInclude.trim() || "Task-specific files only"} | Load |`,
    `| Excluded context | ${asset.contextExclude.trim() || "Unrelated containers"} | Do not load |`,
    "",
    "## Process",
    asset.instructions.trim() || "1. Read STATE.md and scoped inputs.\n2. Produce output.\n3. Run audit.",
    "",
    asset.hardLimits.trim() ? `> **Hard Limits:** ${asset.hardLimits.trim()}` : "",
    asset.uncertaintyPolicy.trim() ? `> **Uncertainty Policy:** ${asset.uncertaintyPolicy.trim()}` : "",
    "",
    "## Outputs",
    "| Artifact | Contract |",
    "|---|---|",
    `| Stage output | ${asset.outputContract.trim() || "Structured Markdown deliverable"} |`,
    "",
    "## Checkpoint",
    asset.icmCheckpoint?.trim() || "Steward reviews output before advancing to the next stage.",
    "",
    "## Audit",
    ...auditItems.map((item) => `- [ ] ${item}`),
    "",
  ]
    .filter((line, idx, arr) => !(line === "" && arr[idx - 1] === ""))
    .join("\n");
}

export function exportAiStudioBundle(asset: StudioAsset): string {
  const sysPrompt = compileSystemInstruction(asset).trim();
  const lines = [
    `# Google AI Studio Bundle — ${asset.title}`,
    "",
    `- **Recommended Model:** \`${asset.defaultModel}\``,
    `- **Asset Mode:** \`${asset.mode}\``,
    `- **Loop Pattern:** \`${asset.loopConfig.pattern}\` (max ${asset.loopConfig.maxIterations} iterations)`,
    "",
    "## 1. System Instructions (Paste into AI Studio)",
    "```text",
    sysPrompt,
    "```",
  ];

  if (asset.schemaFields.length > 0) {
    lines.push("", "## 2. Structured Output JSON Schema", "```json", exportJsonSchema(asset).trim(), "```");
  }

  if (asset.testCases.length > 0) {
    lines.push("", "## 3. Eval Test Cases");
    for (const tc of asset.testCases) {
      lines.push(`### ${tc.name}`, "```text", tc.input.trim(), "```");
      if (tc.assertions.length > 0) {
        lines.push("**Assertions:**");
        for (const a of tc.assertions) {
          lines.push(`- \`${a.kind}\`${a.value ? `: \`${a.value}\`` : ""}${a.label ? ` (${a.label})` : ""}`);
        }
      }
      lines.push("");
    }
  }
  return lines.join("\n").trim() + "\n";
}

export function exportColabNotebook(asset: StudioAsset): string {
  const sysPrompt = compileSystemInstruction(asset).trim();
  const casesJson = JSON.stringify(asset.testCases, null, 2);
  const maxIter = Math.max(1, Math.min(5, asset.loopConfig.maxIterations || 3));

  const setupCode = [
    "# 1. Install current Google Gen AI SDK (`google-genai` >= 3.5.0)",
    "import json, os, re, subprocess, sys, time",
    "subprocess.run([sys.executable, '-m', 'pip', 'install', '-q', '-U', 'google-genai'], check=True)",
    "from google import genai",
    "",
    "def get_api_key():",
    "    try:",
    "        from google.colab import userdata",
    "        k = userdata.get('GEMINI_API_KEY')",
    "        if k: return k.strip()",
    "    except Exception:",
    "        pass",
    "    k = os.environ.get('GEMINI_API_KEY', '').strip()",
    "    if not k:",
    "        raise RuntimeError('Add GEMINI_API_KEY to Colab Secrets or os.environ.')",
    "    return k",
    "",
    `MODEL = ${JSON.stringify(asset.defaultModel)}`,
    `MAX_ITERATIONS = ${maxIter}`,
    `SYSTEM_INSTRUCTION = ${JSON.stringify(sysPrompt)}`,
    `TEST_CASES = json.loads(${JSON.stringify(casesJson)})`,
    "print(f'Loaded {len(TEST_CASES)} test case(s) for {MODEL} (max_iterations={MAX_ITERATIONS})')",
  ].join("\n");

  const evalLoopCode = [
    "# 2. Deterministic Assertion Checker + Bounded Generate -> Eval -> Repair Loop",
    "def check_assertion(text, a):",
    "    kind, val = a['kind'], a.get('value', '')",
    "    if kind == 'contains': return val in text",
    "    if kind == 'not_contains': return val not in text",
    "    if kind == 'regex': return bool(re.search(val, text))",
    "    if kind == 'valid_json':",
    "        try:",
    "            json.loads(text.strip())",
    "            return True",
    "        except Exception:",
    "            return False",
    "    if kind == 'word_count_range':",
    "        lo, hi = [int(x.strip()) for x in val.split(',')]",
    "        wc = len(re.findall(r'\\S+', text))",
    "        return lo <= wc <= hi",
    "    return True",
    "",
    "def run_repair_loop(client, test_case, model=MODEL, max_iter=MAX_ITERATIONS):",
    "    current_input = test_case['input']",
    "    trace = []",
    "    for step in range(1, max_iter + 1):",
    "        t0 = time.time()",
    "        res = client.interactions.create(model=model, system_instruction=SYSTEM_INSTRUCTION, input=current_input)",
    "        out = res.output_text or ''",
    "        ms = round((time.time() - t0) * 1000)",
    "        checks = [{'kind': a['kind'], 'value': a.get('value', ''), 'passed': check_assertion(out, a)} for a in test_case.get('assertions', [])]",
    "        failed = [c for c in checks if not c['passed']]",
    "        trace.append({'iteration': step, 'latency_ms': ms, 'passed': len(checks) - len(failed), 'total': len(checks), 'output': out})",
    "        if not failed:",
    "            break",
    "        current_input = f\"Original input:\\n{test_case['input']}\\n\\nPrevious output:\\n{out}\\n\\nFix ONLY these failed checks: {json.dumps(failed)}\"",
    "    return trace",
    "",
    "client = genai.Client(api_key=get_api_key())",
    "for tc in TEST_CASES:",
    "    trace = run_repair_loop(client, tc)",
    "    last = trace[-1]",
    "    print(f\"=== {tc['name']}: {last['passed']}/{last['total']} passed in {len(trace)} iteration(s) ===\")",
    "    print(last['output'][:1000], '\\n')",
  ].join("\n");

  const nb = {
    cells: [
      {
        cell_type: "markdown",
        metadata: {},
        source: [
          `# HellaPrompter Eval & Loop Harness — ${asset.title}\n`,
          "\n",
          "Generated by **HellaPrompter v0.2 (Context, Eval & Looping Studio)**.\n",
          "Store your `GEMINI_API_KEY` in **Colab Secrets** (left sidebar key icon) and run both cells.",
        ],
      },
      {
        cell_type: "code",
        execution_count: null,
        metadata: {},
        outputs: [],
        source: setupCode.split("\n").map((l, i, arr) => (i < arr.length - 1 ? `${l}\n` : l)),
      },
      {
        cell_type: "code",
        execution_count: null,
        metadata: {},
        outputs: [],
        source: evalLoopCode.split("\n").map((l, i, arr) => (i < arr.length - 1 ? `${l}\n` : l)),
      },
    ],
    metadata: {
      colab: { name: `${slugify(asset.slug || asset.title)}-eval.ipynb`, provenance: [] },
      kernelspec: { display_name: "Python 3", language: "python", name: "python3" },
      language_info: { name: "python", version: "3.10.0" },
    },
    nbformat: 4,
    nbformat_minor: 5,
  };

  return JSON.stringify(nb, null, 2) + "\n";
}
