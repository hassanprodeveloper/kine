import * as z from "zod";
import { defineCommandSchemas } from "./map";

/** `shell.openUrl` (03 §3, Q-1-91): renderer links go through the engine to host RPC `shell.openExternal`; main's https allow-list (Q-1-4) decides. */
export const ShellOpenUrlPayloadSchema = z.strictObject({ url: z.string().min(1) });
export const ShellOpenUrlResultSchema = z.strictObject({});

declare module "./map" {
  interface CommandMap {
    "shell.openUrl": {
      payload: z.input<typeof ShellOpenUrlPayloadSchema>;
      result: z.output<typeof ShellOpenUrlResultSchema>;
    };
  }
}

defineCommandSchemas({
  "shell.openUrl": { payload: ShellOpenUrlPayloadSchema, result: ShellOpenUrlResultSchema },
});
