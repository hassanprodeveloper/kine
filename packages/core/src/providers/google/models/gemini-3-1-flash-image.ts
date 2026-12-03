// Google Gemini 3.1 Flash Image manifest (06 §2.3): 512 size, extreme ratios, <=10 object + 4 character refs.
import type { ModelManifest } from "@kine/schema";
import { manifest as base, BASE_RATIOS, EXTREME_RATIOS, geminiParams } from "./gemini-3-pro-image";

const ratios = [...BASE_RATIOS, ...EXTREME_RATIOS];
const sizes = ["512", "1K", "2K", "4K"];

export const manifest: ModelManifest = {
  ...base,
  id: "gemini-3.1-flash-image",
  providerModelId: "gemini-3.1-flash-image",
  endpoint: "/models/gemini-3.1-flash-image:generateContent",
  displayName: "Gemini 3.1 Flash Image",
  capabilities: { ...base.capabilities, resolutions: sizes, aspectRatios: ratios, prompt: { maxChars: 131_072, refSyntax: "none" } }, // tokens, UNVERIFIED
  params: geminiParams({ ratios, sizes }),
  unverified: base.unverified, // thinkingLevel field path on generateContent stays UNVERIFIED
};
