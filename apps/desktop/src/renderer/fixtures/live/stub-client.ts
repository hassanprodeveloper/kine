// Stub engine port for live-seeded fixtures (dev and test builds only): it stands where the preload's `window.kine`
// would, answers queries from the seed, records every command and acknowledges it with `null`, and sends no frames.
import type { ClientPort } from '@kine/schema/client';
import type { LiveSeed } from './seed';

export interface RecordedCommand {
  type: string;
  payload: unknown;
  stream: string;
}

export interface StubPort extends ClientPort {
  /** Every command the live screen sent, in order. */
  readonly commands: RecordedCommand[];
}

type Request = { kind: string; id: string; type?: string; payload?: unknown; stream?: string };

/** The seed's answer for a query, or undefined when the seed has none. */
export function answerQuery(seed: LiveSeed, type: string, payload?: unknown): unknown {
  if (type === 'project.snapshot') return seed.snapshot;
  if (type === 'script.versions') return seed.scriptVersions;
  // The status bar's three queries (S5-T09b); the free-space answer carries the whole result schema.
  if (type === 'storage.freeSpace') return { freeBytes: seed.freeBytes, totalBytes: seed.freeBytes * 2, writable: true };
  if (type === 'tracker.activity') return { running: seed.running };
  if (type === 'provider.list') return { providers: seed.providers };
  if (type === 'skill.list') return seed.skills ?? [];
  if (type === 'skill.selection') return { names: seed.skillSelection ?? [] };
  if (type === 'scene.detail') return seed.sceneDetails?.[(payload as { sceneId?: string } | undefined)?.sceneId ?? ''];
  if (type === 'scene.edits') return seed.sceneEdits?.[(payload as { sceneId?: string } | undefined)?.sceneId ?? ''] ?? { edits: [] };
  if (type === 'projects.list' && seed.projects !== undefined) return { projects: seed.projects };
  if (type === 'studio.history' && seed.studioHistory !== undefined) {
    const f = (payload ?? {}) as { type?: string; favorites?: boolean; limit?: number };
    const items = seed.studioHistory.filter((r) => (f.type === undefined || f.type === 'all' || r.modality === f.type) && (f.favorites !== true || r.favorite));
    const whole = (f.type === undefined || f.type === 'all') && f.favorites !== true;
    return { items: items.slice(0, f.limit ?? 60), nextCursor: null, total: whole ? (seed.studioTotal ?? items.length) : items.length };
  }
  if (type === 'catalog.models' && seed.catalog !== undefined) {
    // `&models=video` drops the image models (H1 "No model"), as the static fixture does.
    const videoOnly = typeof location !== 'undefined' && new URLSearchParams(location.search).get('models') === 'video';
    const keep = (m: { modality: string }): boolean => !videoOnly || m.modality === 'video';
    return { ...seed.catalog, models: seed.catalog.models.filter(keep), availability: seed.catalog.availability.filter((a) => seed.catalog!.models.some((m) => m.id === a.modelId && keep(m))) };
  }
  // The engine opens the host file dialog here; the fixture "picks" one sheet (S4-T02).
  if (type === 'sheet.probeUpload') return { path: '/fixture/ali_suit_sheet.png', width: 2048, height: 1024, ok: true };
  return undefined;
}

const ATTACH_KIND: Record<string, 'image' | 'video' | 'audio'> = { mp4: 'video', mov: 'video', webm: 'video', mp3: 'audio', wav: 'audio', m4a: 'audio', aac: 'audio' };
/** `studio.attach`: the fixture "copies" the file; no path = the host picker "picks" an image (A-56). */
function stubAttach(payload: unknown, n: number): { assetId: string; kind: 'image' | 'video' | 'audio' } {
  const path = (payload as { path?: string } | undefined)?.path ?? '/fixture/pick.png';
  return { assetId: `fixture-input-${n}`, kind: ATTACH_KIND[path.split('.').pop()?.toLowerCase() ?? ''] ?? 'image' };
}

export function createStubPort(seed: LiveSeed): StubPort {
  const listeners = new Set<(m: unknown) => void>();
  const commands: RecordedCommand[] = [];
  const reply = (m: unknown): void => {
    // Asynchronous like the real port: the client has registered the request before its answer arrives.
    queueMicrotask(() => {
      for (const cb of [...listeners]) cb(m);
    });
  };
  return {
    commands,
    post(raw) {
      const m = raw as Request;
      if (m.kind === 'command') {
        commands.push({ type: m.type ?? '', payload: m.payload, stream: m.stream ?? 'app' });
        // Claude "writes" the sheet prompt here (S4-T04); every other command is acknowledged with null.
        const data = m.type === 'sheet.writePrompt' ? { prompt: 'Fixture sheet prompt written by Claude.' } : m.type === 'studio.attach' ? stubAttach(m.payload, commands.length) : null;
        reply({ kind: 'result', id: m.id, ok: true, data });
      } else if (m.kind === 'query') {
        const data = answerQuery(seed, m.type ?? '', m.payload);
        reply(
          data === undefined
            ? { kind: 'result', id: m.id, ok: false, error: { code: 'internal', message: `fixture stub: no seed for ${m.type ?? ''}`, retryable: false, at: 0 } }
            : { kind: 'result', id: m.id, ok: true, data },
        );
      }
      // subscribe / unsubscribe: the seed is static, so no frames follow.
    },
    onMessage(cb) {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    onPortReset() {
      return () => undefined;
    },
  };
}
