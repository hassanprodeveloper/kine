// Seedream 5.0 Lite manifest (06 §1 rows 6-8, §2.2; docs 2026-12-01). Derived from the 5.5 manifest; model IDs live only in manifests (guard G4).
import type { ModelManifest } from "@kine/schema";
import { manifest as base } from "./seedream-5-5";

export const manifest: ModelManifest = {
  ...base,
  id: "seedream-5.0-lite",
  providerModelId: "seedream-5-0-260128",
  displayName: "Seedream 5.0 Lite",
  capabilities: {
    ...base.capabilities,
    resolutions: ["2K", "3K", "4K"], // plus custom WxH (06 §1)
    refs: { ...base.capabilities.refs, images: 14, total: 14 },
  },
  limits: { ...base.limits, rpm: 500 }, // IPM 500 (06 §2.2, model-list 2026-12-01)
  params: base.params
    .filter((p) => p.key !== "background")
    .map((p) => {
      if (p.key === "size")
        return {
          ...p,
          default: "2K",
          options: ["2K", "3K", "4K"].map((v) => ({ value: v, label: v })),
        };
      if (p.key === "output_format") return { ...p, default: "jpeg" }; // API default on 5.0 pro/flash/lite (06 §2.2)
      return p;
    }),
  rules: base.rules.map((r) =>
    r.id === "SD-1"
      ? {
          ...r,
          forbid: { refs: "images" as const, gt: 14 },
          message: "Seedream 5.0 Lite accepts at most 14 reference images.",
        }
      : {
          ...r,
          message: "Seedream 5.0 Lite has no seed; the value is ignored.",
        },
  ),
  unverified: [...base.unverified],
};
