// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/stickers/registry.ts; imports only.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { DefinitionRegistry } from '../graphics/params';
import type { StickerProvider } from './types';

export class StickersRegistry extends DefinitionRegistry<string, StickerProvider> {
  constructor() {
    super('sticker provider');
  }
}

export const stickersRegistry = new StickersRegistry();
