import * as z from "zod";
import { EditorOriginSchema, EditorProjectSchema, EditorSyncChangeSchema, EditorSyncOfferSchema, EditorWaveformSchema } from "../editor";
import { defineCommandSchemas } from "./map";

// editor.save (E0-T03, 03 §3 `editor`): replaces the editor project when baseRev is current. Emits editor.updated.
export const EditorSaveCommandPayloadSchema = z.strictObject({
  project: EditorProjectSchema,
  baseRev: z.number().int().nonnegative(),
  origin: EditorOriginSchema.default("user"),
});
export const EditorSaveCommandResultSchema = z.strictObject({ rev: z.number().int().min(1) });

// editor.assemble (E1-T02a, A-E1-3): builds the stored editor project from the assembly plan when none exists yet (rev 0).
export const EditorAssembleCommandPayloadSchema = z.strictObject({});
export const EditorAssembleCommandResultSchema = z.strictObject({ rev: z.number().int().nonnegative(), assembled: z.boolean() });

// editor.sync (E2-T03a, A-E2-8): reconciles the stored editor project with the film in the engine; writes only when something changes.
export const EditorSyncCommandPayloadSchema = z.strictObject({
  accept: z.array(z.string().min(1)).default([]),
  rebuild: z.boolean().default(false),
  dryRun: z.boolean().default(false),
});
export const EditorSyncCommandResultSchema = z.strictObject({
  rev: z.number().int().nonnegative(),
  changed: z.boolean(),
  changes: z.array(EditorSyncChangeSchema),
  offers: z.array(EditorSyncOfferSchema),
});

// editor.saveWaveform (E5-T03a, A-E5-5): stores the waveform summary of a ready audio or video asset once.
export const EditorSaveWaveformCommandPayloadSchema = z.strictObject({ assetId: z.string().min(1), summary: EditorWaveformSchema });
export const EditorSaveWaveformCommandResultSchema = z.strictObject({ saved: z.boolean() });

declare module "./map" {
  interface CommandMap {
    "editor.save": { payload: z.input<typeof EditorSaveCommandPayloadSchema>; result: z.output<typeof EditorSaveCommandResultSchema> };
    "editor.assemble": { payload: z.input<typeof EditorAssembleCommandPayloadSchema>; result: z.output<typeof EditorAssembleCommandResultSchema> };
    "editor.sync": { payload: z.input<typeof EditorSyncCommandPayloadSchema>; result: z.output<typeof EditorSyncCommandResultSchema> };
    "editor.saveWaveform": { payload: z.input<typeof EditorSaveWaveformCommandPayloadSchema>; result: z.output<typeof EditorSaveWaveformCommandResultSchema> };
  }
}

defineCommandSchemas({
  "editor.save": { payload: EditorSaveCommandPayloadSchema, result: EditorSaveCommandResultSchema },
  "editor.assemble": { payload: EditorAssembleCommandPayloadSchema, result: EditorAssembleCommandResultSchema },
  "editor.sync": { payload: EditorSyncCommandPayloadSchema, result: EditorSyncCommandResultSchema },
  "editor.saveWaveform": { payload: EditorSaveWaveformCommandPayloadSchema, result: EditorSaveWaveformCommandResultSchema },
});
