import React from "react";
import {
  compileSystemInstruction,
  exportAiStudioBundle,
  exportColabNotebook,
  exportIcmContextMd,
  exportJsonSchema,
  exportSkillMd,
} from "../core/exporters.ts";
import { slugify } from "../core/storage.ts";
import type { StudioAsset } from "../core/types.ts";

interface ExportPanelProps {
  asset: StudioAsset;
}

type ExportFormat = "system" | "skill" | "icm" | "aistudio" | "schema" | "colab";

export const ExportPanel: React.FC<ExportPanelProps> = ({ asset }) => {
  const [format, setFormat] = React.useState<ExportFormat>("aistudio");
  const [copied, setCopied] = React.useState(false);

  const slug = slugify(asset.slug || asset.title);

  const output = React.useMemo(() => {
    switch (format) {
      case "system":
        return { filename: `${slug}-system-prompt.txt`, mime: "text/plain", text: compileSystemInstruction(asset) };
      case "skill":
        return { filename: "SKILL.md", mime: "text/markdown", text: exportSkillMd(asset) };
      case "icm":
        return { filename: "CONTEXT.md", mime: "text/markdown", text: exportIcmContextMd(asset) };
      case "aistudio":
        return { filename: `${slug}-aistudio.md`, mime: "text/markdown", text: exportAiStudioBundle(asset) };
      case "schema":
        return { filename: `${slug}.schema.json`, mime: "application/json", text: exportJsonSchema(asset) };
      case "colab":
        return { filename: `${slug}-eval-loop.ipynb`, mime: "application/x-ipynb+json", text: exportColabNotebook(asset) };
    }
  }, [asset, format, slug]);

  const copy = async () => {
    await navigator.clipboard?.writeText(output.text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const download = () => {
    const blob = new Blob([output.text], { type: output.mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = output.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="panel-stack">
      <div className="tab-pills">
        {(
          [
            ["aistudio", "AI Studio"],
            ["skill", "SKILL.md"],
            ["icm", "ICM CONTEXT.md"],
            ["colab", "Colab .ipynb"],
            ["schema", "JSON Schema"],
            ["system", "Raw System"],
          ] as [ExportFormat, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`pill-btn ${format === key ? "active" : ""}`}
            onClick={() => setFormat(key)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="row-gap">
        <button className="btn btn-primary btn-sm" type="button" onClick={copy}>
          {copied ? "Copied!" : "Copy Output"}
        </button>
        <button className="btn btn-sm" type="button" onClick={download}>
          Download {output.filename}
        </button>
      </div>

      <pre className="code-preview">{output.text}</pre>
    </div>
  );
};
