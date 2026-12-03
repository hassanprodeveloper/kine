// Google Gemini Nano Banana 2.1 manifest (06 §2.3): no 512 size, extreme ratios, thinking minimal/medium/high.
import type { ModelManifest } from "@kine/schema";
import { manifest as base, BASE_RATIOS, EXTREME_RATIOS, geminiParams } from "./gemini-3-pro-image";

const ratios = [...BASE_RATIOS, ...EXTREME_RATIOS];
const sizes = ["1K", "2K", "4K"];

export const manifest: ModelManifest = {
  ...base,
  id: "gemini-nano-banana-2.1",
  providerModelId: "gemini-nano-banana-2.1",
  endpoint: "/models/gemini-nano-banana-2.1:generateContent",
  displayName: "Gemini Nano Banana 2.1",
  capabilities: { ...base.capabilities, resolutions: sizes, aspectRatios: ratios },
  params: geminiParams({ ratios, sizes }),
  unverified: base.unverified,
};
