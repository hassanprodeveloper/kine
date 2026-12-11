// Host RPC between the engine (utilityProcess) and main (Q-1-28, Q-1-29, 01 §1, 12 §2).
// Messages travel over `parentPort`; both sides validate every message with these schemas.
import * as z from "zod";
import { KineErrorSchema } from "./errors";
import { FreesoundResultSchema } from "./commands/sound";
import { EditorCreditSchema } from "./editor";

export const HostRpcRequestSchema = z.strictObject({
  kind: z.literal("rpc"),
  id: z.string().min(1),
  method: z.string().min(1),
  params: z.unknown(),
});
export type HostRpcRequest = z.infer<typeof HostRpcRequestSchema>;

export const HostRpcResultSchema = z.discriminatedUnion("ok", [
  z.strictObject({ kind: z.literal("rpc.result"), id: z.string().min(1), ok: z.literal(true), data: z.unknown() }),
  z.strictObject({ kind: z.literal("rpc.result"), id: z.string().min(1), ok: z.literal(false), error: KineErrorSchema }),
]);
export type HostRpcResult = z.infer<typeof HostRpcResultSchema>;

export const HostRpcMessageSchema = z.union([HostRpcRequestSchema, HostRpcResultSchema]);
export type HostRpcMessage = z.infer<typeof HostRpcMessageSchema>;

const AbsPathSchema = z.string().min(1);

/** Methods main handles (engine -> main). Paths are checked to be absolute by main (12 §7). */
export const mainRpcMethods = {
  "secrets.encrypt": {
    params: z.strictObject({ plaintext: z.string().min(1) }),
    result: z.strictObject({ ciphertextB64: z.string().min(1) }),
  },
  "secrets.decrypt": {
    params: z.strictObject({ ciphertextB64: z.string().min(1) }),
    result: z.strictObject({ plaintext: z.string(), shouldReEncrypt: z.boolean() }),
  },
  "shell.trashItem": {
    params: z.strictObject({ absPath: AbsPathSchema }),
    result: z.null(),
  },
  "shell.openExternal": {
    params: z.strictObject({ url: z.string().min(1) }),
    result: z.null(),
  },
  "shell.showItemInFolder": {
    params: z.strictObject({ absPath: AbsPathSchema }),
    result: z.null(),
  },
  // DL-95 (6): show a folder in the OS file manager (`shell.showItemInFolder`).
  "shell.revealPath": {
    params: z.strictObject({ path: AbsPathSchema }),
    result: z.null(),
  },
  "dialog.openDirectory": {
    params: z.strictObject({}),
    result: z.strictObject({ path: z.string().min(1).nullable() }),
  },
  // DL-101 (2): the export destination picker. `defaultPath` is the remembered folder; null lets main pick the OS videos folder.
  "dialog.chooseExportFolder": {
    params: z.strictObject({ defaultPath: z.string().min(1).nullable() }),
    result: z.strictObject({ path: z.string().min(1).nullable() }),
  },
  // Q-2-52 / Q-2-65: the engine names the file types; the picked path is the only thing that comes back.
  "dialog.openFile": {
    params: z.strictObject({
      filters: z
        .array(
          z.strictObject({
            name: z.string().min(1),
            extensions: z.array(z.string().regex(/^[A-Za-z0-9]+$/)).min(1),
          }),
        )
        .min(1),
    }),
    result: z.strictObject({ path: z.string().min(1).nullable() }),
  },
  // V14-T08: show an OS notification (main only shows it while the window is in the background).
  "notify": {
    params: z.strictObject({
      kind: z.enum(["drafts_ready", "export_done", "paused"]),
      title: z.string(),
      body: z.string(),
      target: z.strictObject({ projectId: z.string(), nodeId: z.string().optional(), sceneId: z.string().optional() }),
    }),
    result: z.null(),
  },
  // V15-T05: the engine tells main how many attempts are running (tray keep-alive).
  "jobs.inFlight": {
    params: z.strictObject({ count: z.number().int().min(0) }),
    result: z.null(),
  },
  // E4-T03a (A-E4-4 (c)): kill the render ffmpeg and reject its pending and later writes with `cancelled`.
  "export.abortRender": {
    params: z.strictObject({ exportId: z.string().min(1) }),
    result: z.null(),
  },
  // E5-T05a (A-E5-9): Freesound search and preview download from main; the plaintext key never leaves main.
  "freesound.search": {
    params: z.strictObject({ ciphertextB64: z.string().min(1), query: z.string().max(200), page: z.number().int().min(1) }),
    result: z.strictObject({ count: z.number().int().min(0), next: z.boolean(), results: z.array(FreesoundResultSchema) }),
  },
  "freesound.download": {
    params: z.strictObject({ ciphertextB64: z.string().min(1), soundId: z.number().int().positive(), destAbs: AbsPathSchema }),
    result: z.strictObject({ credit: EditorCreditSchema }),
  },
} as const;
export type MainRpcMethods = typeof mainRpcMethods;

/** Methods the engine handles (main -> engine). `media.resolve` is registered by 1.30. */
export const engineRpcMethods = {
  "media.resolve": {
    params: z.strictObject({ projectId: z.string().min(1), assetId: z.string().min(1), variant: z.string().min(1) }),
    result: z.strictObject({ absPath: AbsPathSchema, mime: z.string().min(1) }).nullable(),
  },
  // E4-T03a (A-E4-4 (b)): main asks for the render target, reports progress and the end of the encode.
  "export.renderTarget": {
    params: z.strictObject({ projectId: z.string().min(1), exportId: z.string().min(1) }),
    result: z.strictObject({
      ffmpegPath: AbsPathSchema,
      args: z.array(z.string()),
      audioAbs: AbsPathSchema,
      outAbs: AbsPathSchema,
      width: z.number().int().min(2),
      height: z.number().int().min(2),
      fps: z.number().positive(),
      durationFrames: z.number().int().min(1),
      sampleRate: z.number().int().positive(),
      channels: z.number().int().positive(),
    }),
  },
  "export.renderProgress": {
    params: z.strictObject({ projectId: z.string().min(1), exportId: z.string().min(1), pct: z.number().int().min(0).max(99) }),
    result: z.null(),
  },
  "export.renderFinished": {
    params: z.strictObject({ projectId: z.string().min(1), exportId: z.string().min(1), ok: z.boolean(), message: z.string().optional() }),
    result: z.null(),
  },
} as const;
export type EngineRpcMethods = typeof engineRpcMethods;
