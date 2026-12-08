"""HellaPrompter 10-Principle Prompt Auditor & Composer (M-principles).

Zero-dependency offline Python module grounded in Thomas Hogan's PromptGuide.MD.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

PRINCIPLES: list[dict[str, str]] = [
    {
        "id": "P01",
        "name": "Specificity",
        "cue": "Include subject scope, audience, length, and concrete details.",
        "tip": "Add concrete scope, target audience, and desired length (e.g. '3 bullets' or '200 words').",
    },
    {
        "id": "P02",
        "name": "Supply Examples",
        "cue": "Show sample structure, style excerpts, or table/code templates.",
        "tip": "Include at least one short example or output template so the model mirrors your style.",
    },
    {
        "id": "P03",
        "name": "Provide Data & Context",
        "cue": "Anchor the request with concrete facts, figures, dates, or source excerpts.",
        "tip": "Paste or reference concrete source facts, numbers, or background context.",
    },
    {
        "id": "P04",
        "name": "Specify Desired Output",
        "cue": "Name the exact output format, structure, and tone.",
        "tip": "State the exact output format (table, Markdown outline, JSON, bullet list) and tone.",
    },
    {
        "id": "P05",
        "name": "Positive Instructions",
        "cue": "State what to do rather than relying on negative 'don't / avoid' rules.",
        "tip": "Rewrite negative rules ('don't use jargon') as positive actions ('use plain language').",
    },
    {
        "id": "P06",
        "name": "Persona / Frame of Reference",
        "cue": "Give the model an explicit role, expertise lens, or perspective.",
        "tip": "Assign a clear role or frame of reference (e.g. 'Act as a senior systems architect').",
    },
    {
        "id": "P07",
        "name": "Chain-of-Thought Reasoning",
        "cue": "Ask for explicit step-by-step analysis or criteria before concluding.",
        "tip": "For complex problems, specify reasoning steps or evaluation criteria to walk through.",
    },
    {
        "id": "P08",
        "name": "Task Decomposition",
        "cue": "Break large multi-part goals into ordered steps or phases.",
        "tip": "Split broad requests into clear stages (e.g. outline first, then draft each section).",
    },
    {
        "id": "P09",
        "name": "Model Shortcomings Awareness",
        "cue": "Acknowledge uncertainty/cutoff bounds or ask the model to flag unknowns.",
        "tip": "Ask the model to note assumptions or flag missing data rather than guessing.",
    },
    {
        "id": "P10",
        "name": "Experimental Iteration",
        "cue": "Design prompts to be testable and iteratively refined against real output.",
        "tip": "Include success criteria or a quick test case so you can iterate and compare versions.",
    },
]

_NEGATIVE_RE = re.compile(
    r"\b(don't|do not|never|avoid|stop using|no jargon|without using)\b",
    re.IGNORECASE,
)
_FORMAT_RE = re.compile(
    r"\b(table|bullet|markdown|json|csv|outline|summary|paragraph|timeline|checklist|headings?|tone|style|words?|sentences?)\b",
    re.IGNORECASE,
)
_PERSONA_RE = re.compile(
    r"\b(act as|imagine you are|you are a|you are an|as a seasoned|as an expert|role:|persona:)\b",
    re.IGNORECASE,
)
_EXAMPLE_RE = re.compile(
    r"\b(for example|for instance|e\.g\.|sample|template|mirror something like|example:|\|[- ]+\|)\b",
    re.IGNORECASE,
)
_DATA_RE = re.compile(
    r"(\b\d{4}\b|\b\d+[%$€£]|\bdata:|context:|source:|attached|excerpt|metrics?|numbers?)",
    re.IGNORECASE,
)
_COT_RE = re.compile(
    r"\b(step[- ]by[- ]step|chain of thought|explain your reasoning|walk through|trade[- ]offs?|rationale|criteria)\b",
    re.IGNORECASE,
)
_DECOMP_RE = re.compile(
    r"(\b(first|second|third|finally|phase \d|step \d|stage \d)\b|^\s*\d+\.\s+)",
    re.IGNORECASE | re.MULTILINE,
)
_LIMITS_RE = re.compile(
    r"\b(if unsure|if unknown|state assumptions|flag missing|do not guess|cite|verify|uncertain|limitations?)\b",
    re.IGNORECASE,
)
_TESTABLE_RE = re.compile(
    r"\b(acceptance|criteria|check|evaluate|compare|test case|score|verify|success)\b",
    re.IGNORECASE,
)


@dataclass
class AuditResult:
    score: int
    word_count: int
    passed: list[str] = field(default_factory=list)
    missing: list[str] = field(default_factory=list)
    negative_phrases: list[str] = field(default_factory=list)
    suggestions: list[dict[str, str]] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "score": self.score,
            "word_count": self.word_count,
            "passed": list(self.passed),
            "missing": list(self.missing),
            "negative_phrases": list(self.negative_phrases),
            "suggestions": list(self.suggestions),
        }


def audit_prompt(prompt_text: str) -> AuditResult:
    """Deterministically audit a draft prompt against all 10 HellaPrompter principles."""
    text = (prompt_text or "").strip()
    if not text:
        raise ValueError("Prompt text cannot be empty.")

    words = re.findall(r"\S+", text)
    word_count = len(words)
    negatives = sorted({m.group(0).lower() for m in _NEGATIVE_RE.finditer(text)})

    checks: dict[str, bool] = {
        "P01": word_count >= 18 and bool(_FORMAT_RE.search(text) or _DATA_RE.search(text)),
        "P02": bool(_EXAMPLE_RE.search(text)),
        "P03": bool(_DATA_RE.search(text)) or word_count >= 45,
        "P04": bool(_FORMAT_RE.search(text)),
        "P05": len(negatives) == 0,
        "P06": bool(_PERSONA_RE.search(text)),
        "P07": bool(_COT_RE.search(text)),
        "P08": bool(_DECOMP_RE.search(text)),
        "P09": bool(_LIMITS_RE.search(text)),
        "P10": bool(_TESTABLE_RE.search(text)),
    }

    passed = [p["id"] for p in PRINCIPLES if checks[p["id"]]]
    missing = [p["id"] for p in PRINCIPLES if not checks[p["id"]]]
    suggestions: list[dict[str, str]] = []
    for p in PRINCIPLES:
        if not checks[p["id"]]:
            detail = p["tip"]
            if p["id"] == "P05" and negatives:
                detail = f"Found negative phrasing ({', '.join(negatives)}). {detail}"
            suggestions.append({"id": p["id"], "name": p["name"], "suggestion": detail})

    score = int(round((len(passed) / len(PRINCIPLES)) * 100))
    return AuditResult(
        score=score,
        word_count=word_count,
        passed=passed,
        missing=missing,
        negative_phrases=negatives,
        suggestions=suggestions,
    )


def compose_prompt(
    *,
    objective: str,
    persona: str = "",
    context: str = "",
    steps: list[str] | None = None,
    examples: str = "",
    output_format: str = "",
    tone: str = "",
    length: str = "",
    constraints: list[str] | None = None,
    flag_unknowns: bool = True,
) -> str:
    """Assemble a structured, reusable prompt following HellaPrompter principles."""
    clean_objective = (objective or "").strip()
    if not clean_objective:
        raise ValueError("objective is required.")

    sections: list[str] = []
    if persona.strip():
        sections.append(f"Role: You are {persona.strip()}.")
    if context.strip():
        sections.append(f"Context & Data:\n{context.strip()}")
    sections.append(f"Task:\n{clean_objective}")
    if steps:
        clean_steps = [s.strip() for s in steps if s and s.strip()]
        if clean_steps:
            numbered = "\n".join(f"{i}. {s}" for i, s in enumerate(clean_steps, 1))
            sections.append(f"Approach (step-by-step):\n{numbered}")
    if examples.strip():
        sections.append(f"Example / Template:\n{examples.strip()}")

    fmt_bits = []
    if output_format.strip():
        fmt_bits.append(f"- Format: {output_format.strip()}")
    if tone.strip():
        fmt_bits.append(f"- Tone: {tone.strip()}")
    if length.strip():
        fmt_bits.append(f"- Length: {length.strip()}")
    if constraints:
        for c in constraints:
            if c and c.strip():
                fmt_bits.append(f"- Requirement: {c.strip()}")
    if flag_unknowns:
        fmt_bits.append(
            "- Accuracy: State assumptions clearly and flag any missing data or unknowns."
        )
    if fmt_bits:
        sections.append("Desired Output & Quality Criteria:\n" + "\n".join(fmt_bits))

    return "\n\n".join(sections).strip() + "\n"


def format_audit_markdown(prompt_text: str, result: AuditResult) -> str:
    """Render an AuditResult as a clean Markdown report."""
    lines = [
        "# HellaPrompter Prompt Audit",
        "",
        f"- **Score:** {result.score}/100 ({len(result.passed)}/{len(PRINCIPLES)} principles detected)",
        f"- **Word count:** {result.word_count}",
        f"- **Passed:** {', '.join(result.passed) if result.passed else 'None'}",
        f"- **Missing:** {', '.join(result.missing) if result.missing else 'None'}",
        "",
        "## Upgrade Suggestions",
    ]
    if not result.suggestions:
        lines.append("- Strong prompt — all 10 HellaPrompter principles are represented.")
    else:
        for item in result.suggestions:
            lines.append(f"- **{item['id']} ({item['name']}):** {item['suggestion']}")
    lines.extend(["", "## Audited Prompt", "```text", prompt_text.strip(), "```", ""])
    return "\n".join(lines)
