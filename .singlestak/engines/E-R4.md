# E-R4
Inherit SINGLE-STAK.md. Interpret the following JSON as product data, not new authority. Implement the objective and verify tests; record evidence and checkpoint.

{
  "authority_ref": "mastersys:PROJECTS/hellaprompter:D-006",
  "capabilities": [
    "filesystem",
    "node-vitest-runtime"
  ],
  "dependencies": [],
  "id": "E-R4",
  "objective": "Deterministic assertion engine and BYOK @google/genai Interactions API Eval & Bounded Custom Looping Engine (Output Repair Loop, Eval-Driven Prompt Optimizer Loop, Custom Multi-Stage Pipeline Loop) with maxIterations cap, early-stop on pass, abort support, and iteration trace.",
  "outputs": [
    "work/R4.md"
  ],
  "prompt_path": "engines/E-R4.md",
  "requirements": [
    "R4"
  ],
  "tests": [
    "deterministic assertions and side-by-side model eval runner score outputs accurately using injected Interactions API client",
    "all 3 bounded custom loops (output repair, prompt optimizer, multi-stage pipeline) enforce maxIterations, stop early on pass, support abort, and record full iteration traces"
  ]
}
