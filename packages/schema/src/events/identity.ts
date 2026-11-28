import * as z from "zod";
import { IDENTITY_KINDS, IDENTITY_PROVIDERS, IDENTITY_STATUSES } from "../entities";
import { KineErrorSchema } from "../errors";
import { defineEventSchemas } from "./map";

/** 02 §3 identity row fields (changed only). Ids are not secrets (03 §2); never a URL, raw response or key. */
export const IdentityUpdatedSchema = z.strictObject({
  look_id: z.string().optional(),
  provider: z.enum(IDENTITY_PROVIDERS).optional(),
  kind: z.enum(IDENTITY_KINDS).optional(),
  status: z.enum(IDENTITY_STATUSES).optional(),
  external_id: z.string().nullable().optional(),
  external_group_id: z.string().nullable().optional(),
  source_asset_id: z.string().optional(),
  error: KineErrorSchema.nullable().optional(),
  created_at: z.number().optional(),
  updated_at: z.number().optional(),
});

declare module "./map" {
  interface EventMap {
    "identity.updated": z.infer<typeof IdentityUpdatedSchema>;
  }
}
defineEventSchemas({ "identity.updated": IdentityUpdatedSchema });
