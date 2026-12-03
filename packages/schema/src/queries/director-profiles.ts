// director.profiles (DL-111): every video-type profile, no project needed.
import * as z from "zod";
import { ProfileInputSchema } from "../director-profile";
import { ASPECT_RATIOS } from "../film-brief";
import { defineQuerySchemas } from "./map";

export const DirectorProfilesPayloadSchema = z.strictObject({});
export const DirectorProfilesResultSchema = z.strictObject({
  profiles: z.array(
    z.strictObject({
      id: z.string(),
      label: z.string(),
      inputs: z.array(ProfileInputSchema),
      defaultLengthSec: z.number().nullable(),
      defaultAspectRatio: z.enum(ASPECT_RATIOS),
    }),
  ),
});

declare module "./map" {
  interface QueryMap {
    "director.profiles": { payload: z.input<typeof DirectorProfilesPayloadSchema>; result: z.output<typeof DirectorProfilesResultSchema> };
  }
}

defineQuerySchemas({
  "director.profiles": { payload: DirectorProfilesPayloadSchema, result: DirectorProfilesResultSchema },
});
