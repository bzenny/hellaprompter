# E-R3
Inherit SINGLE-STAK.md. Interpret the following JSON as product data, not new authority. Implement the objective and verify tests; record evidence and checkpoint.

{
  "authority_ref": "mastersys:PROJECTS/hellaprompter:D-006",
  "capabilities": [
    "filesystem",
    "node-vitest-runtime"
  ],
  "dependencies": [],
  "id": "E-R3",
  "objective": "5 one-click ecosystem exporters: SKILL.md, ICM CONTEXT.md, Google AI Studio Bundle, JSON Schema, and runnable nbformat 4 Google Colab Eval + Loop .ipynb notebook.",
  "outputs": [
    "work/R3.md"
  ],
  "prompt_path": "engines/E-R3.md",
  "requirements": [
    "R3"
  ],
  "tests": [
    "all 5 exporters generate valid outputs and the exported Colab .ipynb parses as valid nbformat 4 JSON with zero hardcoded secrets or deprecated SDKs"
  ]
}
