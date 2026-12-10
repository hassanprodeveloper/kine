// window.kine = { post, onMessage, onPortReset, getPathForFile, onEngineFatal, relaunch, exportRender } and nothing else (03 §6, Q-1-3).
// The engine MessagePort stays inside the preload; messages are relayed through the bridge.
import { contextBridge, ipcRenderer, webUtils } from 'electron';

const PORT_CHANNEL = 'kine:port';
const PORT_LOST_CHANNEL = 'kine:port-lost';
const ENGINE_FATAL_CHANNEL = 'kine:engine-fatal';
const RELAUNCH_CHANNEL = 'kine:relaunch';
const EXPORT_RENDER_PREFIX = 'kine:export-render:';

/** E4-T03b (A-E4-4): one invoke per call; each resolves after main wrote the bytes, which is the backpressure. */
const invokeRender = (op: string, payload: unknown): Promise<unknown> => ipcRenderer.invoke(`${EXPORT_RENDER_PREFIX}${op}`, payload);
const exportRender = {
  open: (a: unknown) => invokeRender('open', a),
  writeAudio: (a: unknown) => invokeRender('writeAudio', a),
  startVideo: (a: unknown) => invokeRender('startVideo', a),
  writeFrame: (a: unknown) => invokeRender('writeFrame', a),
  finish: (a: unknown) => invokeRender('finish', a),
  abort: (a: unknown) => invokeRender('abort', a),
};

let port: MessagePort | null = null;
let everConnected = false;
let queue: unknown[] = [];
const messageListeners = new Set<(m: unknown) => void>();
const resetListeners = new Set<() => void>();
const fatalListeners = new Set<() => void>();
let fatal = false;

ipcRenderer.on(PORT_CHANNEL, (event) => {
  const next = event.ports[0];
  if (next === undefined) return;
  port?.close();
  port = next;
  port.onmessage = (e: MessageEvent): void => {
    for (const cb of [...messageListeners]) cb(e.data);
  };
  const isReconnect = everConnected;
  everConnected = true;
  // Reset listeners first so the client's resubscribe goes out on the new port.
  if (isReconnect) for (const cb of [...resetListeners]) cb();
  const pending = queue;
  queue = [];
  for (const m of pending) port.postMessage(m);
});

ipcRenderer.on(PORT_LOST_CHANNEL, () => {
  port?.close();
  port = null;
});

ipcRenderer.on(ENGINE_FATAL_CHANNEL, () => {
  fatal = true;
  for (const cb of [...fatalListeners]) cb();
});

contextBridge.exposeInMainWorld('kine', {
  post(envelope: unknown): void {
    if (port !== null) port.postMessage(envelope);
    else if (!everConnected) queue.push(envelope); // before the first port only; after a loss the client times out / resets
  },
  onMessage(cb: (m: unknown) => void): () => void {
    messageListeners.add(cb);
    return () => {
      messageListeners.delete(cb);
    };
  },
  /** A-56: the disk path of a dropped File ('' when it is not on disk); Electron 32 removed File.path. */
  getPathForFile(file: File): string {
    return webUtils.getPathForFile(file);
  },
  onPortReset(cb: () => void): () => void {
    resetListeners.add(cb);
    return () => {
      resetListeners.delete(cb);
    };
  },
  /** V15-T07: the engine crashed past its restart cap; fires at once when it already did. */
  onEngineFatal(cb: () => void): () => void {
    fatalListeners.add(cb);
    if (fatal) cb();
    return () => {
      fatalListeners.delete(cb);
    };
  },
  /** V15-T07: relaunch Kine (main: `app.relaunch()` + `app.exit(0)`). */
  relaunch(): void {
    ipcRenderer.send(RELAUNCH_CHANNEL);
  },
  exportRender,
});
