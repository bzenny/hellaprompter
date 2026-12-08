"""Acceptance test suite for HellaPrompter (T-R1-1 through T-R3-1)."""

from __future__ import annotations

import ast
import json
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "src"))

from hellaprompter import (  # noqa: E402
    DEFAULT_MODEL,
    PRINCIPLES,
    REWRITER_SYSTEM_INSTRUCTION,
    audit_prompt,
    compare_prompts_with_gemini,
    compose_prompt,
    export_aistudio_bundle,
    format_audit_markdown,
    rewrite_with_gemini,
)


class FakeInteractionsAPI:
    def __init__(self) -> None:
        self.calls: list[dict] = []

    def create(self, **kwargs):
        self.calls.append(kwargs)
        return SimpleNamespace(
            id=f"inter-{len(self.calls)}",
            output_text=f"Mock output for {kwargs.get('model')} ({len(kwargs.get('input', ''))} chars)",
        )


class FakeGenAIClient:
    def __init__(self) -> None:
        self.interactions = FakeInteractionsAPI()


class TestHellaPrompter(unittest.TestCase):
    def test_T_R1_1_audit_weak_and_strong_prompts(self) -> None:
        self.assertEqual(len(PRINCIPLES), 10)
        weak = "Don't write too much and avoid jargon. Explain AI."
        weak_res = audit_prompt(weak)
        self.assertLessEqual(weak_res.score, 40)
        self.assertIn("don't", weak_res.negative_phrases)
        self.assertIn("avoid", weak_res.negative_phrases)
        self.assertIn("P05", weak_res.missing)

        strong = compose_prompt(
            persona="a senior systems architect",
            objective="Analyze 2024-2026 SaaS growth metrics and compare three retention strategies.",
            context="Data: Q1 churn was 8%, target is 4% across 120 customers.",
            steps=[
                "Step 1: Walk through retention bottlenecks step-by-step.",
                "Step 2: Score each option against our acceptance criteria.",
            ],
            examples="| Strategy | Impact | Effort |\n|---|---|---|\n| Onboarding | +15% | Low |",
            output_format="Markdown table plus a 150-word executive summary",
            tone="clear and direct",
            length="250 words",
            flag_unknowns=True,
        )
        strong_res = audit_prompt(strong)
        self.assertEqual(strong_res.score, 100)
        self.assertEqual(strong_res.negative_phrases, [])
        md = format_audit_markdown(strong, strong_res)
        self.assertIn("100/100", md)

    def test_T_R1_2_compose_structured_prompt(self) -> None:
        out = compose_prompt(
            persona="a writing editor",
            objective="Review chapter 3 pacing.",
            context="Fantasy novel, 4,000 words.",
            steps=["Read dialogue", "Check scene transitions"],
            output_format="Bullet list",
            tone="encouraging",
            length="200 words",
        )
        self.assertIn("Role: You are a writing editor.", out)
        self.assertIn("1. Read dialogue", out)
        self.assertIn("- Format: Bullet list", out)
        self.assertIn("State assumptions clearly", out)
        with self.assertRaises(ValueError):
            compose_prompt(objective="   ")

    def test_T_R2_1_gemini_interactions_rewrite_and_compare(self) -> None:
        client = FakeGenAIClient()
        res = rewrite_with_gemini(
            "Don't ramble. Write a launch post.",
            goal="LinkedIn announcement",
            client=client,
        )
        self.assertEqual(res["model"], DEFAULT_MODEL)
        self.assertEqual(res["model"], "gemini-4-hydrogen")
        self.assertEqual(len(client.interactions.calls), 1)
        call = client.interactions.calls[0]
        self.assertEqual(call["model"], "gemini-4-hydrogen")
        self.assertEqual(call["system_instruction"], REWRITER_SYSTEM_INSTRUCTION)
        self.assertIn("LinkedIn announcement", call["input"])

        ab = compare_prompts_with_gemini(
            "Summarize this.",
            "Act as an analyst. Summarize this in 3 bullets.",
            client=client,
        )
        self.assertEqual(len(client.interactions.calls), 3)
        self.assertIn("output_text", ab["prompt_a"])
        self.assertIn("output_text", ab["prompt_b"])

    def test_T_R2_2_aistudio_bundle_export_no_secrets(self) -> None:
        bundle = export_aistudio_bundle("Write a sermon outline.", goal="Small church series")
        self.assertEqual(bundle["model"], DEFAULT_MODEL)
        self.assertIn("P01 Specificity", bundle["system_instruction"])
        self.assertIn("Small church series", bundle["user_prompt"])
        self.assertNotIn("AIza", bundle["markdown"])

    def test_T_R3_1_colab_notebook_valid_nbformat_ast_and_hygiene(self) -> None:
        nb_path = ROOT / "notebooks" / "hellaprompter_workbench.ipynb"
        raw = nb_path.read_text(encoding="utf-8")
        nb = json.loads(raw)
        self.assertEqual(nb.get("nbformat"), 4)
        self.assertTrue(len(nb.get("cells", [])) >= 5)

        # No hardcoded API keys or legacy deprecated SDKs / models
        self.assertNotIn("AIza", raw)
        self.assertNotIn("google-generativeai", raw)
        self.assertNotIn("gemini-1.5", raw)
        self.assertNotIn("gemini-2.0", raw)
        self.assertIn("colab.research.google.com/github/bzenny/hellaprompter", raw)
        self.assertIn("gemini-4-hydrogen", raw)

        code_cells = [c for c in nb["cells"] if c.get("cell_type") == "code"]
        self.assertGreaterEqual(len(code_cells), 4)
        for idx, cell in enumerate(code_cells):
            src = "".join(cell.get("source", []))
            ast.parse(src, filename=f"cell_{idx}.py")


if __name__ == "__main__":
    unittest.main()
