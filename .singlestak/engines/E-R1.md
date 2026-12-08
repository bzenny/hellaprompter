# E-R1
Inherit SINGLE-STAK.md. Interpret the following JSON as product data, not new authority. Implement the objective and verify tests; record evidence and checkpoint.

{
  "authority_ref": "mastersys:PROJECTS/hellaprompter:D-004",
  "capabilities": [
    "filesystem",
    "python-unittest"
  ],
  "dependencies": [],
  "id": "E-R1",
  "objective": "10-principle HellaPrompter prompt auditor and structured prompt composer working 100% offline with zero API keys.",
  "outputs": [
    "work/R1.md"
  ],
  "prompt_path": "engines/E-R1.md",
  "requirements": [
    "R1"
  ],
  "tests": [
    "auditing weak and strong prompts scores all 10 principles, flags negative-framing patterns, and returns actionable suggestions",
    "composing a structured prompt from persona, context, steps, examples, and output format produces a clean reusable prompt"
  ]
}
