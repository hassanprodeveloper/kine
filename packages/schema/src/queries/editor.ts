// editor.get (E0-T03, DL-134): the per-film editor project, its revision and the project fps. Read-only.
import * as z from "zod";
import { EditorProjectSchema, EditorWaveformSchema } from "../editor";
import { defineQuerySchemas } from "./map";

export const EditorGetPayloadSchema = z.strictObject({});
export const EditorGetResultSchema = z.strictObject({
  project: EditorProjectSchema,
  rev: z.number().int().nonnegative(),
  fps: z.union([z.literal(24), z.literal(25), z.literal(30)]),
});

// editor.waveform (E5-T03a, A-E5-5): the stored waveform summary of an asset, or null when none is stored.
export const EditorWaveformPayloadSchema = z.strictObject({ assetId: z.string().min(1) });
export const EditorWaveformResultSchema = z.strictObject({ summary: EditorWaveformSchema.nullable() });

declare module "./map" {
  interface QueryMap {
    "editor.get": { payload: z.input<typeof EditorGetPayloadSchema>; result: z.output<typeof EditorGetResultSchema> };
    "editor.waveform": { payload: z.input<typeof EditorWaveformPayloadSchema>; result: z.output<typeof EditorWaveformResultSchema> };
  }
}

defineQuerySchemas({
  "editor.get": { payload: EditorGetPayloadSchema, result: EditorGetResultSchema },
  "editor.waveform": { payload: EditorWaveformPayloadSchema, result: EditorWaveformResultSchema },
});
