import * as z from "zod";

// ShotSpec (05 §5): the structured fields of one shot, stored in `shot.spec_json`. Claude writes them (`shot.writePrompts`),
// the user can edit them. Q-V13-1: V7-T02 extends this file with cuts (DL-105) instead of creating a second schema.
export const SHOT_SIZES = ["ECU", "CU", "MCU", "MS", "MLS", "LS", "ELS", "OTS", "POV", "INSERT"] as const;
export const SHOT_REF_ROLES = ["character", "prop", "location", "keyframe_start", "keyframe_end", "chain_frame", "voice", "style"] as const;

const Text = z.string().nullable();

export const ShotSpecRefSchema = z.strictObject({
  role: z.enum(SHOT_REF_ROLES),
  subjectId: z.string().nullable(),
  lookId: z.string().nullable(),
  assetId: z.string().nullable(),
  purpose: Text,
});

export const ShotSpecSchema = z.strictObject({
  subjectAction: z.string(),
  shotSize: z.enum(SHOT_SIZES).nullable(),
  cameraAngle: Text,
  cameraMovement: Text,
  lens: Text,
  lighting: Text,
  mood: Text,
  environment: Text,
  dialogue: z.array(z.strictObject({ speakerSubjectId: z.string(), line: z.string(), delivery: Text })),
  sound: Text,
  durationSec: z.number(),
  references: z.array(ShotSpecRefSchema),
  continuityNotes: Text,
  negative: Text,
});
export type ShotSpec = z.infer<typeof ShotSpecSchema>;
