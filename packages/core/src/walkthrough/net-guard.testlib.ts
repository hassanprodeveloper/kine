// V11-T01: while installed, every outbound request API the engine could use is counted and refused (Q-V11-1, no-credits rule).
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

export interface NetGuard {
  /** One entry per refused call, e.g. `fetch https://example.invalid`. */
  readonly calls: string[];
  uninstall(): void;
}

const label = (what: string, arg: unknown): string => {
  if (typeof arg === 'string') return `${what} ${arg}`;
  if (arg instanceof URL) return `${what} ${arg.href}`;
  if (arg !== null && typeof arg === 'object' && 'url' in arg) return `${what} ${String((arg as { url: unknown }).url)}`;
  if (arg !== null && typeof arg === 'object') {
    const o = arg as { host?: string; hostname?: string; port?: number };
    return `${what} ${o.hostname ?? o.host ?? ''}:${o.port ?? ''}`;
  }
  return what;
};

export function installNetGuard(): NetGuard {
  const calls: string[] = [];
  const restore: (() => void)[] = [];
  const patch = <T extends object, K extends keyof T>(obj: T, key: K, what: string): void => {
    const original = obj[key];
    (obj as Record<K, unknown>)[key] = ((...args: unknown[]) => {
      calls.push(label(what, args[0]));
      const refused = new Error(`net-guard: ${what} refused`);
      if (what === 'fetch') return Promise.reject(refused);
      throw refused;
    }) as unknown as T[K];
    restore.push(() => void ((obj as Record<K, unknown>)[key] = original));
  };
  patch(globalThis, 'fetch', 'fetch');
  patch(http, 'request', 'http.request');
  patch(http, 'get', 'http.get');
  patch(https, 'request', 'https.request');
  patch(https, 'get', 'https.get');
  patch(net, 'connect', 'net.connect');
  return { calls, uninstall: () => restore.splice(0).reverse().forEach((r) => r()) };
}
