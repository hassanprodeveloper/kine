// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/graphics/registry.ts; imports only.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { DefinitionRegistry } from './params';
import type { GraphicDefinition } from './types';

export class GraphicsRegistry extends DefinitionRegistry<string, GraphicDefinition> {
  constructor() {
    super('graphic');
  }
}

export const graphicsRegistry = new GraphicsRegistry();
