// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/graphics/definitions/shared.ts; imports only.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { ParamDefinition } from "../params";

export type GraphicStrokeAlign = "inside" | "center" | "outside";

export const STROKE_ALIGN_PARAM: ParamDefinition<"strokeAlign"> = {
	key: "strokeAlign",
	label: "Stroke align",
	type: "select",
	default: "center",
	group: "stroke",
	options: [
		{ value: "inside", label: "Inside" },
		{ value: "center", label: "Center" },
		{ value: "outside", label: "Outside" },
	],
};
