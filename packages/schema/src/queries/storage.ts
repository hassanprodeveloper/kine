// storage.* queries (Q-1-50). `storage.freeSpace` backs the onboarding folder step (13 §2 step 5).
import * as z from "zod";
import { defineQuerySchemas } from "./map";

/** Absolute path: a POSIX root or a Windows drive/UNC path (the schema package may not use node:path). */
const ABSOLUTE = /^(\/|[A-Za-z]:[\\/]|\\\\)/;
/** `path` omitted = measure the effective projects root (`settings.projectsRoot ?? paths.projectsRoot`, Q-1-101). */
export const StorageFreeSpacePayloadSchema = z.strictObject({
  path: z.string().min(1).regex(ABSOLUTE, "path must be absolute").optional(),
});
export const StorageFreeSpaceResultSchema = z.strictObject({ freeBytes: z.number().nonnegative() });

declare module "./map" {
  interface QueryMap {
    "storage.freeSpace": {
      payload: z.input<typeof StorageFreeSpacePayloadSchema>;
      result: z.output<typeof StorageFreeSpaceResultSchema>;
    };
  }
}

defineQuerySchemas({
  "storage.freeSpace": { payload: StorageFreeSpacePayloadSchema, result: StorageFreeSpaceResultSchema },
});
