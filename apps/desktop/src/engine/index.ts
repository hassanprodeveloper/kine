// utilityProcess entry (DL-12): receives Paths from main, then the MessagePort(s) main brokers,
// and runs @kine/core. No electron imports at runtime (core stays headless; this is the host adapter).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEngine, createHostRpcClient, NodeProcessRunner, type HostRpcChannel } from '@kine/core';
import { createPortTransport, type EnginePort } from './transport';

interface InitMessage {
  type: 'init';
  packaged: boolean;
  appVersion?: string;
  paths: { userData: string; projectsRoot: string; legacyUserData?: string; videos?: string; resources: string; temp: string; migrations: string };
}

interface ParentMessage {
  data: unknown;
  ports: EnginePort[];
}

const parentPort = process.parentPort;
const transport = createPortTransport();

// Host RPC channel (Q-1-29): engine <-> main over parentPort. Main posts `{kind:'rpc'|'rpc.result'}`
// objects; init/port messages keep their `type` discriminator.
const rpcListeners = new Set<(m: unknown) => void>();
const hostChannel: HostRpcChannel = {
  post: (m) => parentPort.postMessage(m),
  onMessage(cb) {
    rpcListeners.add(cb);
    return () => rpcListeners.delete(cb);
  },
};

// Call-only: the vault's client serves main's requests (`media.resolve`); this one must not answer them first.
const notifyRpc = createHostRpcClient(hostChannel, { serve: false });
let started = false;

/** Q-1-2: unpackaged builds load the Electron-ABI binding built by scripts/build-native.mjs; packaged builds pass none. */
function nativeBinding(packaged: boolean): string | undefined {
  if (packaged) return undefined;
  // The engine bundle is out/main/chunks/<file>.js; the binding lives at out/native/….
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, '../../native/node_modules/better-sqlite3/build/Release/better_sqlite3.node');
}

function start(init: InitMessage): void {
  if (started) return;
  started = true;
  const binding = nativeBinding(init.packaged);
  void createEngine({
    paths: init.paths,
    host: {
      process: new NodeProcessRunner(),
      clock: { now: () => Date.now() },
      timers: {
        setTimeout: (cb, ms) => setTimeout(cb, ms),
        clearTimeout: (h) => clearTimeout(h as NodeJS.Timeout),
      },
      transport,
      hostChannel,
      jobs: { inFlight: (count) => void notifyRpc.call('jobs.inFlight', { count }).catch(() => undefined) },
      notifier: { notify: (e) => void notifyRpc.call('notify', e).catch(() => undefined) },
    },
    boot: { devFlags: [], testMode: __KINE_TEST_MODE__, ...(init.appVersion !== undefined ? { appVersion: init.appVersion } : {}), ...(binding !== undefined ? { nativeBinding: binding } : {}) },
  }).catch((e: unknown) => {
    // Fatal at boot: exit non-zero so the supervisor's restart policy applies.
    process.stderr.write(`engine failed to start: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}\n`);
    process.exit(1);
  });
}

parentPort.on('message', (e: ParentMessage) => {
  const d = e.data as { type?: string } | null;
  if (d?.type === 'init') start(d as InitMessage);
  else if (d?.type === 'port' && e.ports[0] !== undefined) transport.attach(e.ports[0]);
  else if (typeof (e.data as { kind?: unknown } | null)?.kind === 'string') {
    for (const cb of [...rpcListeners]) cb(e.data);
  }
});
