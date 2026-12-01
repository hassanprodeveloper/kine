// MiniMax H3-Max manifest (06 §1 row 24, §3.3; docs 2026-12-01). Derived from the H3 manifest.
import type { ModelManifest } from "@kine/schema";
import { manifest as base, minimaxParams } from "./minimax-h3";

export const manifest: ModelManifest = {
  ...base,
  id: "minimax-h3-max",
  providerModelId: "MiniMax-H3-Max",
  displayName: "MiniMax H3-Max",
  capabilities: {
    ...base.capabilities,
    durations: { min: 5, max: 15, auto: false }, // H3-Max does not support 4 s
    resolutions: ["480P", "768P"], // 2K is H3 and H3-MG only
    frames: { first: true, last: true, lastOnly: false }, // row 24 lists ✓/✓ only
  },
  params: [
    ...minimaxParams({ resolutions: ["480P", "768P"], min: 5, max: 15 }),
    {
      key: "prompt_expansion_mode",
      type: "enum",
      label: "Prompt expansion",
      help: "Kine writes the prompt, so this is off unless you change it.",
      default: "disabled", // the API default is balanced (06 §3.3)
      options: [
        { value: "disabled", label: "Disabled" },
        { value: "balanced", label: "Balanced" },
        { value: "quality", label: "Quality" },
      ],
      providerField: "extra.prompt_expansion_mode",
      group: "advanced",
    },
  ],
  latency: { baseSec: 60, perOutputSec: 8, byResolution: { "480P": 0.6, "768P": 1 } },
  limits: { ...base.limits },
  unverified: [...base.unverified, "limits.rpm", "limits.concurrencyMax", "capabilities.frames.lastOnly"],
};
