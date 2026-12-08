"""HellaPrompter Gemini Interactions API Workbench & AI Studio Exporter (M-workbench).

Uses the current Google Gen AI SDK (`google-genai` >= 3.5.0) Interactions API:
    from google import genai
    client = genai.Client(api_key=...)
    interaction = client.interactions.create(model="gemini-4-hydrogen", ...)
"""

from __future__ import annotations

import os
from typing import Any

from .principles import PRINCIPLES, audit_prompt

DEFAULT_MODEL = "gemini-4-hydrogen"
SUPPORTED_MODELS = (
    "gemini-4-hydrogen",
    "gemini-4-argon",
    "gemini-4-neon",
    "gemini-3.5-flash-lite",
)

REWRITER_SYSTEM_INSTRUCTION = (
    "You are HellaPrompter, an expert AI prompt-engineering coach applying Thomas Hogan's "
    "10 HellaPrompter Principles:\n"
    + "\n".join(f"- {p['id']} {p['name']}: {p['cue']}" for p in PRINCIPLES)
    + "\n\nRewrite draft prompts to be specific, positively framed (stating what to do "
    "instead of what not to do), structured with clear output format, role/persona when "
    "helpful, concrete examples or placeholders for data, and explicit assumption checks. "
    "Return: (1) the upgraded prompt inside a fenced markdown block, and (2) a concise "
    "bulleted changelog citing the principle IDs applied."
)


def resolve_api_key(explicit_key: str | None = None) -> str:
    """Resolve GEMINI_API_KEY from explicit arg, Colab userdata, or environment."""
    if explicit_key and explicit_key.strip():
        return explicit_key.strip()
    try:
        from google.colab import userdata  # type: ignore

        secret = userdata.get("GEMINI_API_KEY")
        if secret and str(secret).strip():
            return str(secret).strip()
    except Exception:
        pass
    env_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if env_key:
        return env_key
    raise RuntimeError(
        "GEMINI_API_KEY not found. Set it in Colab Secrets ('GEMINI_API_KEY') or your environment."
    )


def build_genai_client(api_key: str | None = None) -> Any:
    """Create a Google Gen AI SDK client (requires `pip install -U google-genai`)."""
    from google import genai  # type: ignore

    key = resolve_api_key(api_key)
    return genai.Client(api_key=key)


def rewrite_with_gemini(
    draft_prompt: str,
    *,
    goal: str = "",
    model: str = DEFAULT_MODEL,
    client: Any | None = None,
    api_key: str | None = None,
) -> dict[str, Any]:
    """Rewrite a draft prompt using Gemini Interactions API grounded in the offline audit."""
    audit = audit_prompt(draft_prompt)
    active_client = client if client is not None else build_genai_client(api_key=api_key)

    missing_summary = "\n".join(
        f"- {s['id']} ({s['name']}): {s['suggestion']}" for s in audit.suggestions
    ) or "- All 10 principles present; focus on clarity and precision."

    user_input = (
        f"Draft prompt to upgrade:\n---\n{draft_prompt.strip()}\n---\n\n"
        f"Additional goal/context: {goal.strip() or 'General improvement'}\n\n"
        f"Offline HellaPrompter audit score: {audit.score}/100\n"
        f"Gaps detected:\n{missing_summary}\n"
    )

    interaction = active_client.interactions.create(
        model=model,
        system_instruction=REWRITER_SYSTEM_INSTRUCTION,
        input=user_input,
    )
    return {
        "model": model,
        "interaction_id": getattr(interaction, "id", None),
        "before_audit": audit.to_dict(),
        "upgraded_response": getattr(interaction, "output_text", ""),
    }


def compare_prompts_with_gemini(
    prompt_a: str,
    prompt_b: str,
    *,
    model: str = DEFAULT_MODEL,
    client: Any | None = None,
    api_key: str | None = None,
) -> dict[str, Any]:
    """Run an A/B comparison of two prompts against the same Gemini model."""
    audit_a = audit_prompt(prompt_a)
    audit_b = audit_prompt(prompt_b)
    active_client = client if client is not None else build_genai_client(api_key=api_key)

    res_a = active_client.interactions.create(model=model, input=prompt_a.strip())
    res_b = active_client.interactions.create(model=model, input=prompt_b.strip())
    return {
        "model": model,
        "prompt_a": {
            "audit": audit_a.to_dict(),
            "output_text": getattr(res_a, "output_text", ""),
        },
        "prompt_b": {
            "audit": audit_b.to_dict(),
            "output_text": getattr(res_b, "output_text", ""),
        },
    }


def export_aistudio_bundle(
    draft_prompt: str,
    *,
    goal: str = "",
    model: str = DEFAULT_MODEL,
) -> dict[str, str]:
    """Generate a ready-to-paste Google AI Studio prompt bundle (offline, zero secrets)."""
    audit = audit_prompt(draft_prompt)
    user_turn = (
        f"Upgrade the following prompt using the 10 HellaPrompter Principles.\n"
        f"Goal: {goal.strip() or 'Maximize clarity, structure, and reliability'}\n"
        f"Offline audit score: {audit.score}/100 (missing: {', '.join(audit.missing) or 'none'})\n\n"
        f"Draft prompt:\n{draft_prompt.strip()}"
    )
    markdown = (
        f"# Google AI Studio Bundle — HellaPrompter\n\n"
        f"- **Recommended Model:** `{model}`\n"
        f"- **Offline Audit Score:** `{audit.score}/100`\n\n"
        f"## System Instruction (paste into AI Studio System Instructions)\n\n"
        f"```text\n{REWRITER_SYSTEM_INSTRUCTION}\n```\n\n"
        f"## User Prompt\n\n"
        f"```text\n{user_turn}\n```\n"
    )
    return {
        "model": model,
        "system_instruction": REWRITER_SYSTEM_INSTRUCTION,
        "user_prompt": user_turn,
        "markdown": markdown,
    }
