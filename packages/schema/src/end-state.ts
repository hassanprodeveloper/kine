import * as z from "zod";

/** DL-V8-T08 end state (Q-V8-3): how a shot video take ends, so the next shot can carry it on. */
export const TakeEndStateInputSchema = z.strictObject({
  pose: z.string().min(1).max(200),
  position: z.string().min(1).max(200),
  light: z.string().min(1).max(200),
  props: z.array(z.string().min(1).max(120)).max(10),
});
export const TakeEndStateSchema = TakeEndStateInputSchema.extend({ source: z.enum(["user", "claude"]) });
export type TakeEndStateInput = z.output<typeof TakeEndStateInputSchema>;
export type TakeEndState = z.output<typeof TakeEndStateSchema>;

/** Reads `take.end_state_json`; null for an unset or unreadable value. */
export function parseEndStateJson(raw: string | null): TakeEndState | null {
  if (raw === null) return null;
  try {
    const r = TakeEndStateSchema.safeParse(JSON.parse(raw));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

/** Output of step `take.endState` (V8-T11, DL-119): the end state Claude read from the take's last frame. */
export const TakeEndStateOutputSchema = z.strictObject({ endState: TakeEndStateInputSchema });
export type TakeEndStateOutput = z.output<typeof TakeEndStateOutputSchema>;
