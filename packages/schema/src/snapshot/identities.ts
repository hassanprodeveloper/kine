import * as z from "zod";
import { IDENTITY_KINDS, IDENTITY_PROVIDERS, IDENTITY_STATUSES } from "../entities";
import { KineErrorSchema } from "../errors";
import { defineSnapshotSections } from "./map";

/** An identity as `identity.updated` patches build it (02 §3 identity; `error_json` carried parsed as `error`). */
export const IdentitySnapshotSchema = z.strictObject({
  id: z.string(),
  look_id: z.string(),
  provider: z.enum(IDENTITY_PROVIDERS),
  kind: z.enum(IDENTITY_KINDS),
  external_id: z.string().nullable(),
  external_group_id: z.string().nullable(),
  status: z.enum(IDENTITY_STATUSES),
  source_asset_id: z.string(),
  error: KineErrorSchema.nullable(),
  created_at: z.number(),
  updated_at: z.number(),
});
export type IdentitySnapshot = z.output<typeof IdentitySnapshotSchema>;

declare module "./map" {
  interface ProjectSnapshotSections {
    identities: IdentitySnapshot[];
  }
}
defineSnapshotSections({ identities: z.array(IdentitySnapshotSchema) });
