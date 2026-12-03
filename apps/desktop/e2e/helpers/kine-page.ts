import type { ElectronApplication, Page } from 'playwright';

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** A valid 26-char ULID (time part fixed-width from Date.now, random tail). e2e only needs uniqueness. */
export function testUlid(): string {
  let t = Date.now();
  let time = '';
  for (let i = 0; i < 10; i++) {
    time = ALPHABET[t % 32]! + time;
    t = Math.floor(t / 32);
  }
  let rand = '';
  for (let i = 0; i < 16; i++) rand += ALPHABET[Math.floor(Math.random() * 32)]!;
  return time + rand;
}

export interface ResultEnvelope {
  kind: 'result';
  id: string;
  ok: boolean;
  data?: unknown;
  error?: { code: string; message: string };
}

/** Posts a `query` envelope through `window.kine` and resolves with the matching `result` (rejects after timeoutMs). */
export async function kineQuery(
  page: Page,
  type: string,
  payload: unknown = {},
  timeoutMs = 5000,
): Promise<ResultEnvelope> {
  const id = testUlid();
  return page.evaluate(
    ({ id, type, payload, timeoutMs }) =>
      new Promise<ResultEnvelope>((resolve, reject) => {
        const w = window as unknown as {
          kine: { post(m: unknown): void; onMessage(cb: (m: unknown) => void): () => void };
        };
        const timer = setTimeout(() => {
          off();
          reject(new Error(`no result for ${type} within ${timeoutMs} ms`));
        }, timeoutMs);
        const off = w.kine.onMessage((m) => {
          const r = m as ResultEnvelope;
          if (r.kind === 'result' && r.id === id) {
            clearTimeout(timer);
            off();
            resolve(r);
          }
        });
        w.kine.post({ kind: 'query', id, clientId: 'local-desktop', stream: 'app', type, payload });
      }),
    { id, type, payload, timeoutMs },
  );
}

/** Registers a port-reset counter on the page; returns a reader. */
export async function countPortResets(page: Page): Promise<() => Promise<number>> {
  await page.evaluate(() => {
    const w = window as unknown as { kine: { onPortReset(cb: () => void): () => void }; __resets?: number };
    w.__resets = 0;
    w.kine.onPortReset(() => {
      w.__resets = (w.__resets ?? 0) + 1;
    });
  });
  return () => page.evaluate(() => (window as unknown as { __resets?: number }).__resets ?? 0);
}

/** Replaces main's `shell.showItemInFolder` with a recorder (test builds), so an e2e never opens a file manager. */
export async function stubReveal(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ shell }) => {
    const g = globalThis as unknown as { __revealed: string[] };
    g.__revealed = [];
    shell.showItemInFolder = (p: string) => void g.__revealed.push(p);
  });
}

/** The absolute paths main was asked to reveal since `stubReveal`. */
export const revealed = (app: ElectronApplication): Promise<string[]> => app.evaluate(() => (globalThis as unknown as { __revealed: string[] }).__revealed);
