// Seedance 2.5 manifest (06 §1 row 12, §3.1, §4; Q-1-5, Q-1-6, Q-1-54; DL-32, DL-34, DL-36).
// Model IDs live only in manifests (guard G4).
import type { ModelManifest } from "@kine/schema";

export const manifest: ModelManifest = {
  id: "seedance-2.5",
  provider: "byteplus",
  providerModelId: "dreamina-seedance-2-5-260628",
  endpoint: "/contents/generations/tasks",
  displayName: "Seedance 2.5",
  family: "seedance",
  modality: "video",
  status: "ga", // Q-1-6: no lifecycle label on the model list; in unverified[]
  shutdownDate: null,
  successor: null,
  capabilities: {
    durations: { min: 4, max: 30, auto: true }, // auto = -1
    resolutions: ["480p", "720p", "1080p", "4k"],
    aspectRatios: ["21:9", "16:9", "4:3", "1:1", "3:4", "9:16", "adaptive"],
    refs: {
      images: 30,
      videos: 10,
      audios: 10,
      // Byte limits read "MB" as 10^6 bytes (conservative, Q-1-65); the same applies to the other *Bytes fields.
      // Per-file limits below are enforced by the adapter's validate() (1.26); rules SE-5/6/8 check counts only.
      // SE-6: wav|mp3 <=15 MB each, 2-30 s each, <=30 s total (2.5).
      audio: {
        minSec: 2,
        maxSec: 30,
        totalMaxSec: 30,
        maxBytes: 15_000_000,
        formats: ["wav", "mp3"],
      },
      // SE-5: each 2-30 s, total <=30 s (2.5), <=200 MB.
      video: { minSec: 2, maxSec: 30, totalMaxSec: 30, maxBytes: 200_000_000 },
      // SE-8: ratio 0.4-2.5, sides 300-6000 px (image bytes: imageMaxBytes).
      image: { minRatio: 0.4, maxRatio: 2.5, minSidePx: 300, maxSidePx: 6000 },
      elements: 0,
      total: 50,
      imageMaxBytes: 30_000_000, // "<30 MB" (05 §7)
      requestMaxBytes: 64_000_000, // "body <=64 MB" (05 §7)
      videoTransport: "url_or_asset",
      imageTransport: "data_uri",
    },
    frames: { first: true, last: true, lastOnly: false },
    mutuallyExclusiveModes: [["first_frame", "first_last", "references"]], // SE-1
    nativeAudio: "optional",
    draft: {
      kind: "native",
      draftResolution: "480p",
      finalResolutions: ["1080p", "4k"],
      ttlDays: 14,
    },
    seed: { supported: false }, // DL-36: optional capability ships off
    negativePrompt: "inline", // Q-1-6: no negative_prompt param
    prompt: { maxChars: 6000, refSyntax: "image_n_text" }, // Q-1-6 soft cap
    identity: { kind: "byteplus_asset" },
    variants: { max: 1 },
    lastFrameOutput: true,
  },
  limits: {
    rpm: 180,
    concurrencyDefault: 3,
    concurrencyMax: 10,
    dependsOnAccount: true,
    // 06 SE-7 for 2.5 (Q-1-5): 4K has its own slot pool.
    byResolution: { "4k": { rpm: 15, concurrency: 1 } },
  },
  latency: {
    baseSec: 60,
    perOutputSec: 8,
    byResolution: { "480p": 0.5, "720p": 1, "1080p": 1.8, "4k": 3.5 },
  },
  params: [
    {
      key: "resolution",
      type: "enum",
      label: "Resolution",
      default: "720p",
      options: [
        { value: "480p", label: "480p" },
        { value: "720p", label: "720p" },
        { value: "1080p", label: "1080p" },
        { value: "4k", label: "4K" },
      ],
      providerField: "resolution",
      group: "basic",
    },
    {
      key: "ratio",
      type: "enum",
      label: "Aspect ratio",
      // Kine fallback used only when the project aspect is absent (06 "project aspect"); not a provider fact.
      default: "16:9",
      options: ["21:9", "16:9", "4:3", "1:1", "3:4", "9:16", "adaptive"].map(
        (v) => ({
          value: v,
          label: v,
        }),
      ),
      providerField: "ratio",
      group: "basic",
    },
    {
      key: "duration",
      type: "int",
      label: "Duration (s)",
      help: "-1 lets the model choose the duration.",
      // Kine fallback used only when the shot duration is absent (06 "shot duration"); not a provider fact.
      default: 4,
      // -1 = auto: documented sentinel (06:108 "int range or `auto` (-1)", 06:142 production `duration:-1`).
      options: [{ value: -1, label: "Auto" }],
      min: 4,
      max: 30,
      step: 1, // integer seconds (06 "int range")
      providerField: "duration",
      group: "basic",
    },
    {
      key: "generate_audio",
      type: "bool",
      label: "Generate audio",
      default: true,
      providerField: "generate_audio",
      group: "basic",
    },
    {
      key: "return_last_frame",
      type: "bool",
      label: "Return last frame",
      default: true,
      providerField: "return_last_frame",
      fixed: true,
    },
    {
      key: "watermark",
      type: "bool",
      label: "Watermark",
      default: false,
      providerField: "watermark",
      fixed: true,
    },
    {
      key: "output_format",
      type: "enum",
      label: "Output format",
      default: "mp4",
      options: [
        { value: "mp4", label: "MP4" },
        { value: "mov", label: "MOV" },
      ],
      providerField: "output_format",
      group: "advanced", // Kine UI choice, not a provider fact
    },
    // Kine fallback: the engine sets `draft` from the take kind (06 §3.1), so the manifest default is off.
    {
      key: "draft",
      type: "bool",
      label: "Draft",
      default: false,
      providerField: "draft",
      hidden: true,
    },
    {
      key: "omni_reference_task_type",
      type: "enum",
      label: "Reference task type",
      default: "auto",
      options: [
        { value: "auto", label: "Auto" },
        { value: "reference", label: "Reference" },
      ],
      providerField: "omni_reference_task_type",
      showWhen: { mode: "references" }, // sent only with references (Q-1-52 production note)
      group: "advanced", // Kine UI choice, not a provider fact
    },
    {
      key: "execution_expires_after",
      type: "int",
      label: "Execution expiry (s)",
      default: 172800,
      min: 3600,
      max: 259200,
      providerField: "execution_expires_after",
      group: "advanced",
    },
  ],
  rules: [
    {
      id: "SE-1",
      if: { mode: "references" },
      forbid: { any: [{ mode: "first_frame" }, { mode: "first_last" }] },
      severity: "block",
      message:
        "Frame modes and reference mode cannot be mixed; switch the card to one mode.",
    },
    {
      id: "SE-2",
      if: { any: [{ mode: "first_frame" }, { mode: "first_last" }] },
      set: { ratio: "adaptive" },
      severity: "warn",
      message:
        "Seedance 2.5 frame modes only accept adaptive ratio; ratio was set to adaptive.",
    },
    {
      id: "SE-3",
      if: { param: "draft", eq: true },
      require: { param: "resolution", eq: "480p" },
      severity: "block",
      message: "Drafts are generated at 480p.",
    },
    {
      id: "SE-5",
      if: { refs: "videos", gt: 0 },
      forbid: { refs: "videos", gt: 10 },
      severity: "block",
      message:
        "Seedance 2.5 accepts at most 10 video references (count check).",
    },
    {
      id: "SE-6",
      if: { refs: "audios", gt: 0 },
      forbid: { refs: "audios", gt: 10 },
      severity: "block",
      message:
        "Seedance 2.5 accepts at most 10 audio references (count check).",
    },
    {
      id: "SE-8",
      if: { refs: "images", gt: 0 },
      forbid: { refs: "images", gt: 30 },
      severity: "block",
      message:
        "Seedance 2.5 accepts at most 30 image references (count check).",
    },
  ],
  customForm: "seedance-omni-refs",
  sources: [
    "https://docs.byteplus.com/en/docs/modelark/create-video-generation-task-api",
    "https://docs.byteplus.com/en/docs/modelark/seedance-2-5",
    "https://docs.byteplus.com/en/docs/modelark/model-list",
    "https://docs.byteplus.com/en/docs/modelark/video-generation-tutorial",
  ],
  unverified: [
    "status",
    "capabilities.prompt.maxChars",
    "capabilities.seed.supported",
    "capabilities.draft.ttlDays",
    "capabilities.refs.imageTransport",
    "latency",
    "params.return_last_frame",
    "params.execution_expires_after",
  ],
};
