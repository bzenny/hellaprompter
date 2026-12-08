# HellaPrompter — Interactive Prompt Workbench

[![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/bzenny/hellaprompter/blob/main/notebooks/hellaprompter_workbench.ipynb)

Turn rough ideas into sharp, positively framed, testable prompts using Thomas Hogan's **10 HellaPrompter Principles** — offline in Python, interactively in **Google Colab**, or directly in **Google AI Studio** with the **Gemini Interactions API** (`google-genai` >= 3.5.0).

## Features
- **10-Principle Offline Prompt Auditor (`audit_prompt`):** Instant `0–100` score, negative-framing detector (`don't`, `avoid`, `never`), and principle-by-principle upgrade cues — zero API key required.
- **Structured Prompt Composer (`compose_prompt`):** Builds reusable prompts with role/persona, context/data, step-by-step reasoning, examples, output format, tone, and assumption checks.
- **Gemini 4 Rewriter & A/B Comparator (`rewrite_with_gemini`, `compare_prompts_with_gemini`):** Calls `client.interactions.create(model="gemini-4-hydrogen", ...)` via the official `google-genai` SDK using `GEMINI_API_KEY` from **Colab Secrets** or your environment.
- **Google AI Studio Ready:** Includes [prompts/system-rewriter.md](./prompts/system-rewriter.md) and `export_aistudio_bundle()` for instant AI Studio use.

## Quick Start

### Option 1: Open in Google Colab (One Click)
Click the **Open In Colab** badge above. Cells 1–3 work with zero keys; add `GEMINI_API_KEY` to Colab Secrets to run live Gemini 4 rewrites and A/B comparisons.

### Option 2: Run Locally
```bash
PYTHONPATH=src python3 -m unittest discover -s tests -v
```

To use live Gemini calls locally:
```bash
pip install -U google-genai
export GEMINI_API_KEY="your-key"
```

## License

Apache-2.0 — see [LICENSE](./LICENSE).
