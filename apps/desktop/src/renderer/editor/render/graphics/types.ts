// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/graphics/types.ts; imports only.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { ParamDefinition, ParamValues } from "./params";

export const DEFAULT_GRAPHIC_SOURCE_SIZE = 512;

export interface GraphicRenderContext {
	ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
	params: ParamValues;
	width: number;
	height: number;
}

export interface GraphicDefinition {
	id: string;
	name: string;
	keywords: string[];
	params: ParamDefinition[];
	render(context: GraphicRenderContext): void;
}

export interface GraphicInstance {
	definitionId: string;
	params: ParamValues;
}
