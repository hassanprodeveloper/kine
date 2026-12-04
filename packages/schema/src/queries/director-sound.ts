// director.sound (V12-T02): advisory sound-plan findings over every scene. Read-only.
import * as z from "zod";
import { defineQuerySchemas } from "./map";

export const SOUND_FINDING_CODES = ["action_without_sound", "few_silences", "no_turn", "transition_invalid"] as const;

export const DirectorSoundPayloadSchema = z.strictObject({});
export const DirectorSoundResultSchema = z.strictObject({
  findings: z.array(
    z.strictObject({
      code: z.enum(SOUND_FINDING_CODES),
      sceneId: z.string().nullable(),
      shotId: z.string().nullable(),
      cutOrd: z.number().int().nullable(),
      message: z.string(),
    }),
  ),
});

declare module "./map" {
  interface QueryMap {
    "director.sound": { payload: z.input<typeof DirectorSoundPayloadSchema>; result: z.output<typeof DirectorSoundResultSchema> };
  }
}

defineQuerySchemas({
  "director.sound": { payload: DirectorSoundPayloadSchema, result: DirectorSoundResultSchema },
});
