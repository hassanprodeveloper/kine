// storage.* queries (Q-1-50). `storage.freeSpace` backs the onboarding folder step (13 §2 step 5).
import * as z from "zod";
import { defineQuerySchemas } from "./map";

/** Absolute path: a POSIX root or a Windows drive/UNC path (the schema package may not use node:path). */
const ABSOLUTE = /^(\/|[A-Za-z]:[\\/]|\\\\)/;
/** `path` omitted = measure the films root (`paths.projectsRoot`, DL-95). */
export const StorageFreeSpacePayloadSchema = z.strictObject({
  path: z.string().min(1).regex(ABSOLUTE, "path must be absolute").optional(),
});
/** `totalBytes`: whole volume (statfs blocks x bsize). `writable`: Kine can create a file in the folder, or its nearest existing parent. */
export const StorageFreeSpaceResultSchema = z.strictObject({
  /** The absolute folder asked for (the payload `path`, or the films root), not its nearest existing parent. */
  path: z.string().min(1),
  freeBytes: z.number().nonnegative(),
  totalBytes: z.number().nonnegative(),
  writable: z.boolean(),
});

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
