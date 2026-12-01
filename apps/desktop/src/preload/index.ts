// window.kine = { post, onMessage, onPortReset, getPathForFile } and nothing else (03 §6, Q-1-3).
// The engine MessagePort stays inside the preload; messages are relayed through the bridge.
import { contextBridge, ipcRenderer, webUtils } from 'electron';

const PORT_CHANNEL = 'kine:port';
const PORT_LOST_CHANNEL = 'kine:port-lost';

let port: MessagePort | null = null;
let everConnected = false;
let queue: unknown[] = [];
const messageListeners = new Set<(m: unknown) => void>();
const resetListeners = new Set<() => void>();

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
});
