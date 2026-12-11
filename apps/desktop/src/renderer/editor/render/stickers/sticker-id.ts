// Sticker ids are "<provider>:<value>". Ported from opencut-classic (pinned cf5e79e9) apps/web/src/stickers/sticker-id.ts; positional arguments.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
export function parseStickerId(stickerId: string): { providerId: string; providerValue: string } {
  const id = stickerId.trim();
  if (!id) throw new Error('Sticker ID must be a non-empty string');
  const sep = id.indexOf(':');
  if (sep <= 0 || sep === id.length - 1) throw new Error(`Invalid sticker ID format: "${stickerId}". Expected "provider:value".`);
  return { providerId: id.slice(0, sep).trim(), providerValue: id.slice(sep + 1).trim() };
}

export const buildStickerId = (providerId: string, providerValue: string): string => `${providerId}:${providerValue}`;
