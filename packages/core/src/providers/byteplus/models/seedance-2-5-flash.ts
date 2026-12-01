// Seedance 2.5 Flash manifest (06 §1 row 13, §3.1; docs 2026-12-01). Derived from the 2.5 manifest; model IDs live only in manifests (guard G4).
import type { ModelManifest } from "@kine/schema";
import { manifest as base } from "./seedance-2-5";

export const manifest: ModelManifest = {
  ...base,
  id: "seedance-2.5-flash",
  providerModelId: "dreamina-seedance-2-5-flash-261115",
  displayName: "Seedance 2.5 Flash",
  capabilities: {
    ...base.capabilities,
    resolutions: ["480p", "720p"],
    // 06 §1 row 13 refs 10/5/5 (20 total); "<=5 audio clips (durations UNVERIFIED)": per-clip bounds copied from 2.5, in unverified[].
    refs: {
      ...base.capabilities.refs,
      images: 10,
      videos: 5,
      audios: 5,
      total: 20,
    },
    draft: { kind: "none" }, // "does not support Draft mode" (06 §3.1)
  },
  limits: {
    rpm: 180,
    concurrencyDefault: 3,
    concurrencyMax: 10,
    dependsOnAccount: true,
  }, // no 4K pool (06 SE-7)
  latency: {
    baseSec: 60,
    perOutputSec: 8,
    byResolution: { "480p": 0.5, "720p": 1 },
  },
  params: base.params
    .filter((p) => p.key !== "draft")
    .map((p) =>
      p.key === "resolution"
        ? {
            ...p,
            options: [
              { value: "480p", label: "480p" },
              { value: "720p", label: "720p" },
            ],
          }
        : p,
    ),
  rules: [
    ...base.rules
      .filter(
        (r) =>
          r.id !== "SE-3" &&
          r.id !== "SE-5" &&
          r.id !== "SE-6" &&
          r.id !== "SE-8",
      )
      .map((r) =>
        r.id === "SE-2"
          ? {
              ...r,
              message:
                "Seedance 2.5 Flash frame modes only accept adaptive ratio; ratio was set to adaptive.",
            }
          : r,
      ),
    {
      id: "SE-5",
      if: { refs: "videos", gt: 0 },
      forbid: { refs: "videos", gt: 5 },
      severity: "block",
      message:
        "Seedance 2.5 Flash accepts at most 5 video references (count check).",
    },
    {
      id: "SE-6",
      if: { refs: "audios", gt: 0 },
      forbid: { refs: "audios", gt: 5 },
      severity: "block",
      message:
        "Seedance 2.5 Flash accepts at most 5 audio references (count check).",
    },
    {
      id: "SE-8",
      if: { refs: "images", gt: 0 },
      forbid: { refs: "images", gt: 10 },
      severity: "block",
      message:
        "Seedance 2.5 Flash accepts at most 10 image references (count check).",
    },
  ],
  sources: [
    ...base.sources,
    "https://docs.byteplus.com/docs/en/modelark/model-list.md",
  ],
  unverified: [
    ...base.unverified.filter((u) => u !== "capabilities.draft.ttlDays"),
    "capabilities.refs.audio",
    "limits.dependsOnAccount",
  ],
};
