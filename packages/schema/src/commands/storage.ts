// storage.* commands (03 §3, 10 §11): cleanup tools. `dryRun: true` lists and moves nothing.
import * as z from "zod";
import { defineCommandSchemas } from "./map";

export const StorageDeleteUnselectedTakesPayloadSchema = z.strictObject({
  scope: z.enum(["project", "scene"]),
  /** The project id for scope `project`, the scene id for scope `scene`. */
  id: z.string().min(1),
  dryRun: z.boolean(),
});
export const StorageDeleteUnselectedTakesResultSchema = z.strictObject({
  items: z.array(z.strictObject({ takeId: z.string(), relPath: z.string(), bytes: z.number().int().nonnegative() })),
  bytes: z.number().int().nonnegative(),
});

export const StoragePurgeProxiesPayloadSchema = z.strictObject({ projectId: z.string().min(1), dryRun: z.boolean() });
export const StoragePurgeProxiesResultSchema = z.strictObject({
  items: z.array(z.strictObject({ assetId: z.string(), relPath: z.string(), bytes: z.number().int().nonnegative() })),
  bytes: z.number().int().nonnegative(),
});

declare module "./map" {
  interface CommandMap {
    "storage.deleteUnselectedTakes": {
      payload: z.input<typeof StorageDeleteUnselectedTakesPayloadSchema>;
      result: z.output<typeof StorageDeleteUnselectedTakesResultSchema>;
    };
    "storage.purgeProxies": {
      payload: z.input<typeof StoragePurgeProxiesPayloadSchema>;
      result: z.output<typeof StoragePurgeProxiesResultSchema>;
    };
  }
}

defineCommandSchemas({
  "storage.deleteUnselectedTakes": { payload: StorageDeleteUnselectedTakesPayloadSchema, result: StorageDeleteUnselectedTakesResultSchema },
  "storage.purgeProxies": { payload: StoragePurgeProxiesPayloadSchema, result: StoragePurgeProxiesResultSchema },
});
