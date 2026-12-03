// Seedance 2.0 manifest (06 §1 rows 14-16, §3.1; docs 2026-12-01). Derived from the 2.5 manifest; model IDs live only in manifests (guard G4).
import type { ModelManifest } from "@kine/schema";
import { manifest as base } from "./seedance-2-5";

export const manifest: ModelManifest = {
  ...base,
  id: "seedance-2.0",
  providerModelId: "dreamina-seedance-2-0-260128",
  displayName: "Seedance 2.0",
  capabilities: {
    ...base.capabilities,
    durations: { min: 4, max: 15, auto: true },
    resolutions: ["480p", "720p", "1080p", "4k"],
    refs: {
      ...base.capabilities.refs,
      images: 9,
      videos: 3,
      audios: 3,
      total: 15, // 9+3+3 sum; 06 gives no 2.0 total, in unverified[]
      // SE-5/6: 2-15 s each, total <=15 s (06 §3.1); audio wav|mp3 <=15 MB.
      audio: {
        minSec: 2,
        maxSec: 15,
        totalMaxSec: 15,
        maxBytes: 15_000_000,
        formats: ["wav", "mp3"],
      },
      video: { minSec: 2, maxSec: 15, totalMaxSec: 15, maxBytes: 200_000_000 },
    },
    draft: { kind: "none" }, // native draft is 2.5 only (06 §3.1)
  },
  limits: {
    rpm: 180,
    concurrencyDefault: 3,
    concurrencyMax: 10,
    dependsOnAccount: true,
    byResolution: { "4k": { rpm: 15, concurrency: 1 } }, // SE-7: 2.0 only (model-list 2026-12-01)
  },
  latency: {
    baseSec: 60,
    perOutputSec: 8,
    byResolution: { "480p": 0.5, "720p": 1, "1080p": 1.8, "4k": 3.5 },
  },
  // 2.0 family: mp4 only, no draft, no omni_reference_task_type (06 §3.1 common-param table).
  params: base.params
    .filter(
      (p) =>
        p.key !== "draft" &&
        p.key !== "output_format" &&
        p.key !== "omni_reference_task_type",
    )
    .map((p) => {
      if (p.key === "resolution")
        return {
          ...p,
          options: [
            { value: "480p", label: "480p" },
            { value: "720p", label: "720p" },
            { value: "1080p", label: "1080p" },
            { value: "4k", label: "4K" },
          ],
        };
      if (p.key === "duration") return { ...p, max: 15 };
      return p;
    }),
  rules: [
    ...base.rules.filter((r) => r.id === "SE-1"),
    {
      id: "SE-4",
      if: { refs: "audios", gt: 0 },
      require: {
        any: [
          { refs: "images", gt: 0 },
          { refs: "videos", gt: 0 },
        ],
      },
      severity: "block",
      message: "Audio references need at least one image or video reference.",
    },
    {
      id: "SE-5",
      if: { refs: "videos", gt: 0 },
      forbid: { refs: "videos", gt: 3 },
      severity: "block",
      message: "Seedance 2.0 accepts at most 3 video references (count check).",
    },
    {
      id: "SE-6",
      if: { refs: "audios", gt: 0 },
      forbid: { refs: "audios", gt: 3 },
      severity: "block",
      message: "Seedance 2.0 accepts at most 3 audio references (count check).",
    },
    {
      id: "SE-8",
      if: { refs: "images", gt: 0 },
      forbid: { refs: "images", gt: 9 },
      severity: "block",
      message: "Seedance 2.0 accepts at most 9 image references (count check).",
    },
  ],
  sources: [
    ...base.sources.filter((u) => !u.includes("seedance-2-5")),
    "https://docs.byteplus.com/docs/en/modelark/seedance-2-0.md",
  ],
  unverified: [
    ...base.unverified.filter((u) => u !== "capabilities.draft.ttlDays"),
    "capabilities.refs.total",
  ],
};
