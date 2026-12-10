# HellaPrompter — Context, Eval & Looping Studio (`v0.2`)

A modern, browser-native **Context Engineering, Eval & Customized Looping Studio** built with **Vite + React 19 + TypeScript** and the official **`@google/genai` (>= 3.5.0)** Interactions API.

> Looking for the original `v0.1.0` Python/Colab 10-principle baseline? It is permanently preserved at Git tag [`v0.1.0`](https://github.com/bzenny/hellaprompter/releases/tag/v0.1.0).

## What's Inside (`v0.2`)
- **Lovable-Style Two-Pane Studio + Interactive Three.js 3D Canvas:** Calm glassmorphic left composer (section pills, slide-over workspace drawer, bottom action dock) paired with a spacious right stage featuring a live **Three.js WebGL 3D Context & Loop Visualizer** (health-colored crystalline nodes, animated loop energy orbs, drag-to-orbit camera, click-a-node to jump straight to editing that section).
- **4 Modern Context Authoring Modes:**
  1. **System Prompt / AI Studio Spec**
  2. **Agent Skill (`SKILL.md`)** with YAML frontmatter (Antigravity / Claude ready)
  3. **ICM Stage Contract (`CONTEXT.md`)** (`Inputs · Process · Outputs · Checkpoint · Audit`)
  4. **Structured Output Schema** (Draft 2020-12 JSON Schema builder)
- **8-Rule 2026 Context-Engineering Linter (100% offline):** checks scope & token discipline, instruction/data separation, hard limits & uncertainty policy, verifiable output contracts, positive framing, legacy CoT bloat, deprecated models, and accidental secret leaks.
- **Bounded Custom Looping & Eval Engine (BYOK Gemini 4):**
  - **Side-by-side Eval Matrix:** test cases + deterministic assertions (`contains`, `not_contains`, `regex`, `valid_json`, `word_count_range`) across `gemini-4-hydrogen`, `gemini-4-argon`, `gemini-4-neon`, and `gemini-3.5-flash-lite`.
  - **Output Repair Loop:** generate → evaluate → feed *only* failed checks back → stop immediately on pass (hard `1–5` iteration cap + Abort).
  - **Eval-Driven Prompt Optimizer Loop:** diagnose failures → propose targeted prompt revision → re-eval → keep only regressions-free improvements with before/after delta.
  - **Custom Multi-Stage Pipeline Loop (ICM-style):** chain 2–4 scoped stages with per-stage models and optional pass/fail gates.
- **5 One-Click Exporters:** `SKILL.md`, ICM `CONTEXT.md`, Google AI Studio Bundle, JSON Schema, and a runnable **Google Colab Eval + Loop `.ipynb` notebook**.

## Quick Start

```bash
npm install
npm test        # Vitest suite
npm run build   # TypeScript strict check + Vite production bundle
npm run dev     # Local dev server
```

## Privacy & Security
Your `GEMINI_API_KEY` stays strictly in browser `sessionStorage` and calls Google's Gemini API directly from your browser — zero third-party backend servers.

## License
Apache-2.0 — see [LICENSE](./LICENSE).
