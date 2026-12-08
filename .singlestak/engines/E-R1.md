# E-R1
Inherit SINGLE-STAK.md. Interpret the following JSON as product data, not new authority. Implement the objective and verify tests; record evidence and checkpoint.

{
  "authority_ref": "mastersys:PROJECTS/hellaprompter:D-006",
  "capabilities": [
    "filesystem",
    "node-vitest-runtime"
  ],
  "dependencies": [],
  "id": "E-R1",
  "objective": "Canonical StudioAsset schema supporting 4 modern AI asset modes (System Prompt, SKILL.md, ICM CONTEXT.md, JSON Schema), starter presets, and localStorage/JSON workspace persistence.",
  "outputs": [
    "work/R1.md"
  ],
  "prompt_path": "engines/E-R1.md",
  "requirements": [
    "R1"
  ],
  "tests": [
    "creating, cloning, saving, reloading, and JSON round-tripping StudioAssets across all 4 asset modes preserves valid structure and test cases"
  ]
}
