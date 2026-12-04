import * as z from "zod";

// Sound plan (V12-T01, spec 02 §scene, Q-V12-1): one plan per scene, edited by hand (`scene.setSoundPlan`) or drafted by Claude (V12-T09).
export const MUSIC_STATES = ["none", "enter", "hold", "swell", "exit"] as const;
export const TRANSITION_KINDS = ["j_cut", "l_cut"] as const;

/** One sound for one visible action: the cut `cutOrd` of shot `shotId`. */
export const SoundEntrySchema = z.strictObject({
  shotId: z.string().min(1),
  cutOrd: z.number().int().min(1),
  sound: z.string().trim().min(1).max(200),
});

/** A planned silence at one cut. */
export const SoundSilenceSchema = z.strictObject({
  shotId: z.string().min(1),
  cutOrd: z.number().int().min(1),
  durationSec: z.number().min(0.2).max(10),
  reason: z.string().trim().max(200),
});

/** A J-cut or L-cut: the sound of `toShotId` leads into (j_cut) or trails out of (l_cut) the cut from `fromShotId`. */
export const SoundTransitionSchema = z.strictObject({
  kind: z.enum(TRANSITION_KINDS),
  fromShotId: z.string().min(1),
  toShotId: z.string().min(1),
  leadSec: z.number().min(0.1).max(5),
});

export const SoundPlanSchema = z.strictObject({
  ambience: z.string().trim().min(1).max(200),
  foley: z.array(z.string().trim().min(1).max(120)).max(8),
  music: z.strictObject({ state: z.enum(MUSIC_STATES), note: z.string().trim().max(200) }),
  entries: z.array(SoundEntrySchema).max(200),
  silences: z.array(SoundSilenceSchema).max(20),
  transitions: z.array(SoundTransitionSchema).max(50),
  isTurn: z.boolean(),
});
export type SoundPlan = z.output<typeof SoundPlanSchema>;
