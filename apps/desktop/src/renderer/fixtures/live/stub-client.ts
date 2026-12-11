// Stub engine port for live-seeded fixtures (dev and test builds only): it stands where the preload's `window.kine`
// would, answers queries from the seed, records every command and acknowledges it with `null`, and sends no frames.
import { emptyEditorProject, type PreflightIssueDto, type QueryMap } from '@kine/schema';
import type { ClientPort } from '@kine/schema/client';
import { tickerNow } from '../../store/ticker';
import { FREESOUND_PAGES, FREESOUND_ROWS } from './freesound';
import { FREESOUND_PROVIDER_ROW, LIVE_PROJECT_ID, type LiveSeed } from './seed';
import { FIXTURE_MODELS, fixtureTranscripts } from './transcripts';

/** How long the stub engine takes to write a sheet prompt, so the "Claude is writing the prompt…" loader shows (S12-T04). */
const WRITE_PROMPT_DELAY_MS = 1200;

const REPORTED_ISSUE_ID = '01JFX00000000000000000REPT';
const DUPLICATED_VERSION_ID = '01JFX00000000000000000DUPV';
const REVISED_TAKE_ID = '01JFX00000000000000000REVT';

export interface RecordedCommand {
  type: string;
  payload: unknown;
  stream: string;
}

export interface StubPort extends ClientPort {
  /** Every command the live screen sent, in order. */
  readonly commands: RecordedCommand[];
  /** E2-T03b: sends the next `editorSyncSteps` events as one frame; the next `editor.sync` stores that step's project. */
  step?(): void;
}

type Request = { kind: string; id: string; type?: string; payload?: unknown; stream?: string };

/** The seed's answer for a query, or undefined when the seed has none. */
export function answerQuery(seed: LiveSeed, type: string, payload?: unknown): unknown {
  if (type === 'project.snapshot') return seed.snapshot;
  if (type === 'script.versions') return seed.scriptVersions;
  // The status bar's three queries (S5-T09b); the free-space answer carries the whole result schema.
  if (type === 'storage.freeSpace') return { path: '/Users/hassan/Kine', freeBytes: seed.freeBytes, totalBytes: seed.freeBytes * 2, writable: true };
  if (type === 'tracker.activity') return { running: seed.running };
  if (type === 'tracker.running') return { groups: (seed.runningGroups ?? []).map((g) => ({ ...g, items: g.items.map((i) => ({ ...i, startedAt: tickerNow() - i.startedAt })) })) };
  if (type === 'llm.usageLimits') return seed.usage ?? null;
  // E5-T05b: the key status the Sounds tab re-reads after `provider.saveKey`; the other snapshot fields are not served.
  if (type === 'app.snapshot') return { providers: seed.providers.filter((p) => p.state === 'connected').map((p) => ({ provider: p.id, kind: 'api_key', last4: p.last4, status: 'valid', testedAt: null })) };
  if (type === 'provider.list') return { providers: seed.providers };
  if (type === 'take.detail') return seed.takeDetails?.[(payload as { takeId?: string } | undefined)?.takeId ?? ''];
  if (type === 'take.issues') return { issues: seed.takeIssues?.[(payload as { takeId?: string } | undefined)?.takeId ?? ''] ?? [] };
  if (type === 'take.reviseEstimate') return seed.reviseEstimate;
  if (type === 'export.formats') return { formats: ['mp4_h264', 'mp4_h265', 'mov_prores_422', 'mov_prores_422_hq', 'edl', 'fcpxml'].map((format) => ({ format, available: true })) };
  // E5-T03b: the stored waveform summaries, by asset id (empty by default).
  if (type === 'editor.waveform') return { summary: seed.editorWaveforms?.[(payload as { assetId?: string } | undefined)?.assetId ?? ''] ?? null };
  if (type === 'editor.get') return seed.editor ?? { project: emptyEditorProject(), rev: 0, fps: 24 };
  if (type === 'film.guide') return seed.guide ?? { markdown: null, rev: null, source: null, state: null };
  if (type === 'lessons.list') {
    const status = (payload as { status?: string } | undefined)?.status;
    return { lessons: (seed.lessons ?? []).filter((l) => status === undefined || l.status === status) };
  }
  if (type === 'skill.list') return seed.skills ?? [];
  if (type === 'skill.selection') return { names: seed.skillSelection ?? [] };
  if (type === 'scene.detail') return seed.sceneDetails?.[(payload as { sceneId?: string } | undefined)?.sceneId ?? ''];
  if (type === 'scene.edits') return seed.sceneEdits?.[(payload as { sceneId?: string } | undefined)?.sceneId ?? ''] ?? { edits: [] };
  // The node dialogs' and inspector's read-only queries (A-U6-1, U6-T05): answered only where the seed carries them.
  if (type === 'shot.promptPreview' && seed.promptPreviews !== undefined) return seed.promptPreviews[(payload as { shotId?: string } | undefined)?.shotId ?? ''];
  if (type === 'shot.cuts' && seed.shotCuts !== undefined) return seed.shotCuts[(payload as { shotId?: string } | undefined)?.shotId ?? ''];
  if (type === 'film.context') return seed.filmContext;
  if (type === 'project.preferences') return seed.preferences;
  if (type === 'style.candidates') return seed.styleCandidates;
  if (type === 'credits.ledger') return seed.creditsLedger;
  if (type === 'script.lastReview') return seed.scriptLastReview ?? null;
  if (type === 'director.lastReview') return seed.directorLastReview;
  if (type === 'treatment.get') return seed.treatment;
  if (type === 'director.story') return seed.directorStory;
  if (type === 'treatment.differ') return seed.treatmentDiffer;
  if (type === 'projects.list' && seed.projects !== undefined) return { projects: seed.projects };
  if (type === 'studio.library') return { projectId: '01FIXTURESTUDIO000000000000' };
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

export interface Placed {
  id: string;
  /** The node type, so the hook can order by pipeline kind. */
  kind?: string;
  x: number;
  y: number;
}
/**
 * Playwright's `page.exposeFunction('__kineFixtureLayout', …)` (DL-74 behavior specs): the Node side runs the core
 * `arrange` / `resolveOverlap`, because the renderer never imports core. It gets the command type, its payload and every
 * node's current position, and returns the nodes that moved.
 */
export type LayoutHook = (type: 'canvas.arrange' | 'node.place', payload: unknown, current: Placed[]) => Promise<Placed[]>;
const layoutHook = (): LayoutHook | undefined => (globalThis as { __kineFixtureLayout?: LayoutHook }).__kineFixtureLayout;

export function createStubPort(seed: LiveSeed): StubPort {
  const listeners = new Set<(m: unknown) => void>();
  const commands: RecordedCommand[] = [];
  const reply = (m: unknown): void => {
    // Asynchronous like the real port: the client has registered the request before its answer arrives.
    queueMicrotask(() => {
      for (const cb of [...listeners]) cb(m);
    });
  };
  const positions = new Map<string, Placed>((seed.snapshot?.nodes ?? []).map((n) => [n.id, { id: n.id, kind: n.type, x: n.x, y: n.y }]));
  let seq = seed.snapshot?.lastSeq ?? 0;
  /** Runs the layout hook, applies its moves and sends them as one `node.upserted` frame, like the engine. */
  const layout = (m: Request, hook: LayoutHook): void => {
    void hook(m.type as 'canvas.arrange' | 'node.place', m.payload, [...positions.values()]).then(
      (moved) => {
        for (const p of moved) positions.set(p.id, { ...positions.get(p.id), ...p });
        reply({ kind: 'result', id: m.id, ok: true, data: m.type === 'node.place' ? (moved[0] ?? null) : { moved: moved.length } });
        if (moved.length > 0) {
          const from = seq + 1;
          seq += moved.length;
          reply({
            kind: 'frame',
            stream: m.stream ?? 'app',
            fromSeq: from,
            toSeq: seq,
            events: moved.map((p, i) => ({ seq: from + i, ts: 0, type: 'node.upserted', entityId: p.id, data: { x: p.x, y: p.y } })),
          });
        }
      },
      (err: unknown) =>
        reply({ kind: 'result', id: m.id, ok: false, error: { code: 'internal', message: String(err), retryable: false, at: 0 } }),
    );
  };
  /** `look.delete` (DL-80): refused as `locked` while a shot uses the look; otherwise acknowledged with a `look.removed` frame. */
  const deleted = new Set<string>();
  const reported = new Map<string, string>();
  const deleteLook = (m: Request): void => {
    const lookId = (m.payload as { lookId?: string } | undefined)?.lookId ?? '';
    const row = seed.snapshot?.looks.find((l) => l.id === lookId);
    const uses = (seed.snapshot?.shotLooks ?? []).filter((l) => l.look_id === lookId).length;
    if (row === undefined || deleted.has(lookId) || uses > 0) {
      const message = uses > 0 ? `Used by ${uses} shot${uses === 1 ? '' : 's'}` : 'Unknown look';
      reply({ kind: 'result', id: m.id, ok: false, error: { code: uses > 0 ? 'locked' : 'invalid_request', message, retryable: false, at: 0 } });
      return;
    }
    deleted.add(lookId);
    reply({ kind: 'result', id: m.id, ok: true, data: { lookId } });
    seq += 1;
    reply({ kind: 'frame', stream: m.stream ?? 'app', fromSeq: seq, toSeq: seq, events: [{ seq, ts: 0, type: 'look.removed', entityId: lookId, data: { id: lookId, subjectId: row.subject_id } }] });
  };
  /** `look.create` (DL-84): acknowledged with the new look id and a `look.upserted` frame, so the section list grows like the engine's would. */
  let created = 0;
  const createLook = (m: Request): void => {
    const p = (m.payload ?? {}) as { subjectId?: string; name?: string };
    created += 1;
    const lookId = `01JFX${String(8000 + created).padStart(21, '0')}`;
    const name = p.name ?? '';
    reply({ kind: 'result', id: m.id, ok: true, data: { lookId } });
    seq += 1;
    reply({
      kind: 'frame',
      stream: m.stream ?? 'app',
      fromSeq: seq,
      toSeq: seq,
      events: [{ seq, ts: 0, type: 'look.upserted', entityId: lookId, data: { subject_id: p.subjectId ?? '', name, slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), description: '', locked_sheet_asset_id: null, locked_at: null, voice_ref_asset_id: null, derived_from_look_id: null, panel_crops: null } }],
    });
  };
  const fixes: { shotId: string; issues: PreflightIssueDto[]; lint: QueryMap['shot.promptPreview']['result']['lint'] }[] = [];
  let specRev = 0;
  const bumpSpec = (m: Request, shotId: string, extra: Record<string, unknown> = {}): void => {
    seq += 1;
    specRev += 1;
    reply({ kind: 'frame', stream: m.stream ?? 'app', fromSeq: seq, toSeq: seq, events: [{ seq, ts: 0, type: 'shot.upserted', entityId: shotId, data: { spec: { fixtureRev: specRev }, ...extra } }] });
  };
  /** E2-T03b: steps sent by `step()` and not yet stored by an `editor.sync`. */
  let stepsSent = 0;
  let stepsStored = 0;
  let editorExportId: string | null = null;
  // E8-T01d: the transcription models' states and the steps `__kineFixtureTranscribeStep()` releases, one per call.
  const modelState = new Map<string, { state: string; receivedBytes: number }>(FIXTURE_MODELS.map((m) => [m.id, { state: seed.transcribeModels?.[m.id] ?? 'absent', receivedBytes: seed.transcribeModels?.[m.id] === 'ready' ? m.totalBytes : 0 }]));
  const transcribeSteps: (() => void)[] = [];
  const runs = new Map<string, string[]>();
  const sendApp = (stream: string, type: string, data: unknown): void => {
    seq += 1;
    reply({ kind: 'frame', stream, fromSeq: seq, toSeq: seq, events: [{ seq, ts: 0, type, entityId: 'transcribe', data }] });
  };
  const sendModel = (modelId: string, state: string, pct: number): void => {
    const total = FIXTURE_MODELS.find((m) => m.id === modelId)?.totalBytes ?? 1;
    const receivedBytes = Math.round((total * pct) / 100);
    modelState.set(modelId, { state, receivedBytes });
    sendApp('app', 'transcribe.model', { modelId, state, receivedBytes, totalBytes: total });
  };
  (globalThis as { __kineFixtureTranscribeStep?: () => void }).__kineFixtureTranscribeStep = () => transcribeSteps.shift()?.();
  return {
    commands,
    step() {
      const next = seed.editorSyncSteps?.[stepsSent];
      if (next === undefined) return;
      stepsSent += 1;
      const from = seq + 1;
      seq += next.events.length;
      reply({ kind: 'frame', stream: `project:${LIVE_PROJECT_ID}`, fromSeq: from, toSeq: seq, events: next.events.map((e, i) => ({ seq: from + i, ts: 0, ...e })) });
    },
    post(raw) {
      const m = raw as Request;
      if (m.kind === 'command') {
        commands.push({ type: m.type ?? '', payload: m.payload, stream: m.stream ?? 'app' });
        const hook = layoutHook();
        if (hook !== undefined && (m.type === 'canvas.arrange' || m.type === 'node.place')) {
          layout(m, hook);
          return;
        }
        // `script.duplicate` (A-U13-6): appends the next draft version with the duplicated text; no frame, the callers reload `script.versions`.
        if (m.type === 'script.duplicate') {
          const from = seed.scriptVersions.find((v) => v.id === (m.payload as { versionId?: string } | undefined)?.versionId);
          if (from === undefined) {
            reply({ kind: 'result', id: m.id, ok: false, error: { code: 'invalid_request', message: 'Unknown version', retryable: false, at: 0 } });
            return;
          }
          const next = { id: DUPLICATED_VERSION_ID, version: Math.max(...seed.scriptVersions.map((v) => v.version)) + 1, source: 'edited' as const, sha256: 'fixture-duplicate', createdAt: from.createdAt + 1, approvedAt: null, ...(from.text !== undefined ? { text: from.text } : {}) };
          seed.scriptVersions = [...seed.scriptVersions, next];
          reply({ kind: 'result', id: m.id, ok: true, data: { versionId: next.id } });
          return;
        }
        // E8-T01d: the transcription commands; each queues its events for `__kineFixtureTranscribeStep()`.
        if (m.type === 'transcribe.downloadModel') {
          const id = (m.payload as { modelId: string }).modelId;
          reply({ kind: 'result', id: m.id, ok: true, data: { state: 'downloading' } });
          transcribeSteps.push(() => sendModel(id, 'downloading', 0), () => sendModel(id, 'downloading', 50), () => sendModel(id, 'downloading', 100), () => sendModel(id, 'ready', 100));
          return;
        }
        if (m.type === 'transcribe.cancelDownload') {
          const id = (m.payload as { modelId: string }).modelId;
          transcribeSteps.length = 0;
          reply({ kind: 'result', id: m.id, ok: true, data: { cancelled: true } });
          sendModel(id, 'absent', 0);
          return;
        }
        if (m.type === 'transcribe.removeModel') {
          const id = (m.payload as { modelId: string }).modelId;
          reply({ kind: 'result', id: m.id, ok: true, data: { removed: true } });
          sendModel(id, 'absent', 0);
          return;
        }
        if (m.type === 'transcribe.run') {
          const runId = 'run-1';
          runs.set(runId, (m.payload as { assetIds: string[] }).assetIds);
          const stream = `project:${LIVE_PROJECT_ID}`;
          reply({ kind: 'result', id: m.id, ok: true, data: { runId } });
          const total = runs.get(runId)?.length ?? 1;
          transcribeSteps.push(
            () => sendApp(stream, 'transcribe.progress', { runId, state: 'running', doneAssets: 0, totalAssets: total, pct: 50 }),
            () => sendApp(stream, 'transcribe.progress', { runId, state: 'done', doneAssets: total, totalAssets: total, pct: 100 }),
          );
          return;
        }
        if (m.type === 'transcribe.cancel') {
          transcribeSteps.length = 0;
          reply({ kind: 'result', id: m.id, ok: true, data: { cancelled: true } });
          sendApp(`project:${LIVE_PROJECT_ID}`, 'transcribe.progress', { runId: 'run-1', state: 'cancelled', doneAssets: 0, totalAssets: 1, pct: 0 });
          return;
        }
        // E6-T03, E5-T04b: an editor import answers the E6-T01d image, or the 2 s audio 'Tone' for kind audio (the call is already recorded above).
        if (m.type === 'media.import' && (m.payload as { target?: { editor?: boolean } } | undefined)?.target?.editor === true) {
          const audio = (m.payload as { kind?: string }).kind === 'audio';
          reply({ kind: 'result', id: m.id, ok: true, data: audio ? { assetId: 'audio-fixture', durationMs: 2000, name: 'Tone' } : { assetId: 'img-fixture' } });
          return;
        }
        // E4-T04: `export.editor` answers the seeded path, then plays `export.updated` running → done (or held, or a delivery failure).
        if (m.type === 'export.editor') {
          const exportId = '01JFX0000000000000000EXPED';
          editorExportId = exportId;
          reply({ kind: 'result', id: m.id, ok: true, data: { exportId, path: seed.editorExportPath ?? 'fast' } });
          const send = (state: string, progress: number, error: unknown = null): void => {
            seq += 1;
            reply({ kind: 'frame', stream: `project:${LIVE_PROJECT_ID}`, fromSeq: seq, toSeq: seq, events: [{ seq, ts: 0, type: 'export.updated', entityId: exportId, data: { exportId, state, progress, out_rel_path: null, error } }] });
          };
          const outcome = seed.editorExportOutcome ?? 'done';
          setTimeout(() => send('running', 40), 50);
          if (outcome === 'done') setTimeout(() => send('done', 100), 900);
          if (outcome === 'delivery-failed') setTimeout(() => send('failed', 100, { code: 'export_destination_unwritable', message: 'The destination folder is not writable.', retryable: true, at: 0 }), 900);
          return;
        }
        if (m.type === 'export.cancel' && editorExportId !== null) {
          const id = editorExportId;
          reply({ kind: 'result', id: m.id, ok: true, data: {} });
          seq += 1;
          reply({ kind: 'frame', stream: `project:${LIVE_PROJECT_ID}`, fromSeq: seq, toSeq: seq, events: [{ seq, ts: 0, type: 'export.updated', entityId: id, data: { exportId: id, state: 'cancelled', progress: 40, out_rel_path: null, error: null } }] });
          return;
        }
        if (m.type === 'export.retryDelivery' || m.type === 'export.reveal') {
          reply({ kind: 'result', id: m.id, ok: true, data: {} });
          return;
        }
        // Export film folder… (DL-101 (4), V16-T05): the picker answers a folder and the copy answers its delivered folder.
        if (m.type === 'export.chooseDestination') {
          reply({ kind: 'result', id: m.id, ok: true, data: { path: '/Users/me/Exports' } });
          return;
        }
        if (m.type === 'project.exportFolder') {
          reply({ kind: 'result', id: m.id, ok: true, data: { path: '/Users/me/Exports/film_film_20261204-120000' } });
          return;
        }
        // DL-131 (3), SA2-T02: `shot.preflight` answers the seeded issues still open; `shot.fixIssues` "rewrites" the fixture spec (drops the
        // named lint issues from the pre-flight list and the Next prompt lint, then a `shot.upserted` frame bumps the spec); `undo` restores the last fix.
        if (m.type === 'shot.preflight' && seed.shotIssues !== undefined) {
          const id = (m.payload as { shotId?: string } | undefined)?.shotId ?? '';
          reply({ kind: 'result', id: m.id, ok: true, data: { issues: seed.shotIssues[id] ?? [] } });
          return;
        }
        if (m.type === 'shot.fixIssues' && seed.shotIssues !== undefined) {
          const pl = m.payload as { shotId: string; issues: { source: string; message: string }[] };
          if (seed.shotFixFails === true) {
            reply({ kind: 'result', id: m.id, ok: false, error: { code: 'internal', message: 'Claude could not fix these issues.', retryable: true, at: 0 } });
            return;
          }
          if (seed.shotOverrideProposal !== undefined) {
            reply({ kind: 'result', id: m.id, ok: true, data: { shotId: pl.shotId, changedFields: [], unresolved: [], overrideProposal: seed.shotOverrideProposal } });
            return;
          }
          const names = new Set(pl.issues.map((i) => i.message));
          const open = seed.shotIssues[pl.shotId] ?? [];
          const preview = seed.promptPreviews?.[pl.shotId];
          fixes.push({ shotId: pl.shotId, issues: open, lint: preview?.lint ?? [] });
          seed.shotIssues[pl.shotId] = open.filter((i) => !names.has(i.message));
          if (preview !== undefined) preview.lint = preview.lint.filter((l) => !names.has(l.message));
          reply({ kind: 'result', id: m.id, ok: true, data: { shotId: pl.shotId, changedFields: ['mood'], unresolved: [], overrideProposal: null } });
          bumpSpec(m, pl.shotId);
          return;
        }
        // SA2-T03: `shot.update {prompt}` replaces the custom prompt (the preview stays `override`, so the Edited badge stays) or is refused.
        if (m.type === 'shot.update' && seed.shotOverrideProposal !== undefined) {
          const pl = m.payload as { shotId: string; prompt?: string };
          if (seed.shotUpdateRefuses !== undefined) {
            reply({ kind: 'result', id: m.id, ok: false, error: { code: 'invalid_request', message: seed.shotUpdateRefuses, retryable: false, at: 0 } });
            return;
          }
          const preview = seed.promptPreviews?.[pl.shotId];
          if (preview !== undefined && pl.prompt !== undefined) Object.assign(preview, { prompt: pl.prompt, formatted: pl.prompt, chars: pl.prompt.length, lint: [] });
          reply({ kind: 'result', id: m.id, ok: true, data: { id: pl.shotId } });
          bumpSpec(m, pl.shotId, { prompt_override: pl.prompt ?? null });
          return;
        }
        if (m.type === 'undo' && fixes.length > 0) {
          const f = fixes.pop()!;
          seed.shotIssues![f.shotId] = f.issues;
          if (seed.promptPreviews?.[f.shotId] !== undefined) seed.promptPreviews[f.shotId]!.lint = f.lint;
          reply({ kind: 'result', id: m.id, ok: true, data: { applied: 'shot.fixIssues', canUndo: fixes.length > 0, canRedo: true } });
          bumpSpec(m, f.shotId);
          return;
        }
        // `shot.writePrompts` (SA1-T02): fills the shots' specs and the next prompt, then sends `shot.upserted` like the engine; `?fail=writePrompts` refuses it.
        if (m.type === 'shot.writePrompts') {
          const ids = (m.payload as { shotIds?: string[] } | undefined)?.shotIds ?? [];
          if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('fail') === 'writePrompts') {
            setTimeout(() => reply({ kind: 'result', id: m.id, ok: false, error: { code: 'llm_failed', message: 'Claude could not write the prompt', retryable: true, at: 0 } }), 50);
            return;
          }
          const spec = { subjectAction: 'Ali walks to the rail.' };
          const prompt = 'Medium shot. Ali walks to the rail.';
          setTimeout(() => {
            for (const id of ids) seed.promptPreviews = { ...seed.promptPreviews, [id]: { source: 'formatted', prompt, formatted: prompt, negative: null, truncatedFields: [], chars: prompt.length, maxChars: 2000, modelId: 'seedance-2.5', lint: [] } };
            reply({ kind: 'result', id: m.id, ok: true, data: { shotIds: ids } });
            seq += 1;
            reply({ kind: 'frame', stream: m.stream ?? 'app', fromSeq: seq, toSeq: seq, events: ids.map((id) => ({ seq, ts: 0, type: 'shot.upserted', entityId: id, data: { spec } })) });
          }, 400);
          return;
        }
        if (m.type === 'look.create') {
          createLook(m);
          return;
        }
        // `scene.approve` (DL-91): acknowledged, then a `scene.upserted` frame sets `approved_at`, as the engine's event does.
        if (m.type === 'scene.approve') {
          const sceneId = (m.payload as { sceneId?: string } | undefined)?.sceneId ?? '';
          reply({ kind: 'result', id: m.id, ok: true, data: { id: sceneId, outcome: 'approved' } });
          seq += 1;
          reply({ kind: 'frame', stream: m.stream ?? 'app', fromSeq: seq, toSeq: seq, events: [{ seq, ts: 0, type: 'scene.upserted', entityId: sceneId, data: { approved_at: tickerNow() } }] });
          return;
        }
        // `look.lock` replacing a locked look without `confirm` is refused as `locked` (look-lock.ts, DL-98 (4)); with it, acknowledged.
        if (m.type === 'look.lock') {
          const pl = m.payload as { action?: string; lookId?: string; confirm?: boolean } | undefined;
          const look = seed.snapshot.looks.find((l) => l.id === pl?.lookId);
          if (pl?.action === 'lock' && look?.locked_at != null && pl.confirm !== true) {
            reply({ kind: 'result', id: m.id, ok: false, error: { code: 'locked', message: 'The look is locked. Confirm to replace its sheet.', retryable: false, at: 0 } });
            return;
          }
        }
        if (m.type === 'look.delete') {
          deleteLook(m);
          return;
        }
        // E5-T03b: `editor.saveWaveform` stores the summary in the page's map (the call is already recorded above).
        if (m.type === 'editor.saveWaveform') {
          const p = m.payload as { assetId: string; summary: NonNullable<LiveSeed['editorWaveforms']>[string] };
          seed.editorWaveforms = { ...seed.editorWaveforms, [p.assetId]: p.summary };
          reply({ kind: 'result', id: m.id, ok: true, data: { saved: true } });
          return;
        }
        // E1-T02b: `editor.assemble` stores the seed's assembled project once (rev 0 → 1); `editor.save` is the engine's compare-and-set.
        if (m.type === 'editor.assemble') {
          const cur = seed.editor;
          if ((cur === undefined || cur.rev === 0) && seed.editorAssembled !== undefined) {
            seed.editor = { project: seed.editorAssembled, rev: 1, fps: 24 };
            reply({ kind: 'result', id: m.id, ok: true, data: { rev: 1, assembled: true } });
          } else reply({ kind: 'result', id: m.id, ok: true, data: { rev: cur?.rev ?? 0, assembled: false } });
          return;
        }
        // E2-T04: an accepted offer or a rebuild stores the seeded project at rev + 1; a dry run only answers the diff; otherwise the seeded offers.
        if (m.type === 'editor.sync' && seed.editorOffers !== undefined) {
          const p = m.payload as { accept?: string[]; rebuild?: boolean; dryRun?: boolean };
          const cur = seed.editor ?? { project: emptyEditorProject(), rev: 0, fps: 24 as const };
          const id = p.accept?.[0];
          const accepted = id === undefined ? undefined : seed.editorAccepted?.[id];
          if (accepted !== undefined && id !== undefined) {
            seed.editor = { ...cur, project: accepted, rev: cur.rev + 1 };
            seed.editorOffers = seed.editorOffers.filter((o) => o.id !== id);
            reply({ kind: 'result', id: m.id, ok: true, data: { rev: cur.rev + 1, changed: true, changes: [], offers: seed.editorOffers } });
            return;
          }
          if (p.rebuild === true && seed.editorRebuild !== undefined) {
            if (p.dryRun === true) {
              reply({ kind: 'result', id: m.id, ok: true, data: { rev: cur.rev, changed: false, changes: seed.editorRebuild.changes, offers: seed.editorOffers } });
              return;
            }
            seed.editor = { ...cur, project: seed.editorRebuild.project, rev: cur.rev + 1 };
            seed.editorOffers = [];
            reply({ kind: 'result', id: m.id, ok: true, data: { rev: cur.rev + 1, changed: true, changes: seed.editorRebuild.changes, offers: [] } });
            return;
          }
          reply({ kind: 'result', id: m.id, ok: true, data: { rev: cur.rev, changed: false, changes: [], offers: seed.editorOffers } });
          return;
        }
        // E2-T03b (A-E2-10): `editor.sync` stores the next released step at rev + 1, else answers "nothing changed".
        if (m.type === 'editor.sync') {
          const cur = seed.editor ?? { project: emptyEditorProject(), rev: 0, fps: 24 as const };
          const step = stepsStored < stepsSent ? seed.editorSyncSteps?.[stepsStored] : undefined;
          if (step === undefined) {
            reply({ kind: 'result', id: m.id, ok: true, data: { rev: cur.rev, changed: false, changes: [], offers: [] } });
            return;
          }
          stepsStored += 1;
          seed.editor = { ...cur, project: step.project, rev: cur.rev + 1 };
          const before = new Set(cur.project.tracks.main.elements.map((e) => `${e.id}:${e.type}`));
          const changes = step.project.tracks.main.elements.filter((e) => !before.has(`${e.id}:${e.type}`)).map((e) => ({ kind: 'replace' as const, elementId: e.id, name: e.name }));
          reply({ kind: 'result', id: m.id, ok: true, data: { rev: cur.rev + 1, changed: true, changes, offers: [] } });
          return;
        }
        if (m.type === 'editor.save') {
          const p = m.payload as { project: NonNullable<LiveSeed['editor']>['project']; baseRev: number };
          const cur = seed.editor ?? { project: emptyEditorProject(), rev: 0, fps: 24 as const };
          if (p.baseRev !== cur.rev) {
            reply({ kind: 'result', id: m.id, ok: false, error: { code: 'invalid_request', message: `stale_rev: stored ${cur.rev}, got ${p.baseRev}`, retryable: false, at: 0 } });
            return;
          }
          seed.editor = { ...cur, project: p.project, rev: cur.rev + 1 };
          reply({ kind: 'result', id: m.id, ok: true, data: { rev: cur.rev + 1 } });
          return;
        }
        // E5-T05b: `provider.saveKey` for freesound connects it (the recorded call is the proof); `sound.search` answers two pages, `sound.import` the fixture tone.
        if (m.type === 'provider.saveKey' && (m.payload as { provider?: string } | undefined)?.provider === 'freesound') {
          if (!seed.providers.some((p) => p.id === 'freesound')) seed.providers = [...seed.providers, FREESOUND_PROVIDER_ROW];
          reply({ kind: 'result', id: m.id, ok: true, data: { last4: 'last' } });
          return;
        }
        if (m.type === 'provider.removeKey' && (m.payload as { provider?: string } | undefined)?.provider === 'freesound') {
          seed.providers = seed.providers.filter((p) => p.id !== 'freesound');
          reply({ kind: 'result', id: m.id, ok: true, data: null });
          return;
        }
        if (m.type === 'sound.search') {
          const page = (m.payload as { page?: number } | undefined)?.page ?? 1;
          reply({ kind: 'result', id: m.id, ok: true, data: { count: FREESOUND_ROWS.length, next: page < FREESOUND_PAGES.length, results: FREESOUND_PAGES[page - 1] ?? [] } });
          return;
        }
        if (m.type === 'sound.import') {
          const r = FREESOUND_ROWS.find((x) => x.soundId === (m.payload as { soundId?: number } | undefined)?.soundId);
          if (r === undefined) reply({ kind: 'result', id: m.id, ok: false, error: { code: 'invalid_request', message: 'Unknown sound', retryable: false, at: 0 } });
          else reply({ kind: 'result', id: m.id, ok: true, data: { assetId: 'audio-fixture', durationMs: 2000, name: r.name, credit: { source: 'freesound', soundId: r.soundId, name: r.name, author: r.author, license: r.license, licenseName: r.licenseName, url: r.url } } });
          return;
        }
        // Claude "writes" the sheet prompt here (S4-T04), after a delay so the loader shows (S12-T04); every other command is acknowledged with null.
        if (m.type === 'sheet.writePrompt') {
          setTimeout(() => reply({ kind: 'result', id: m.id, ok: true, data: { prompt: 'Fixture sheet prompt written by Claude.' } }), WRITE_PROMPT_DELAY_MS);
          return;
        }
        // `sheet.inspect` (S19-T07): Claude's inspection, after a delay so the loader shows.
        if (m.type === 'sheet.inspect') {
          setTimeout(
            () => reply({ kind: 'result', id: m.id, ok: true, data: { issues: [{ category: 'character_inconsistency', severity: 'high', note: 'The jacket color differs between views.' }, { category: 'outfit_or_prop_drift', severity: 'low', note: 'The left hand is cropped.' }], suggestions: ['Keep the jacket red in every view.'] } }),
            WRITE_PROMPT_DELAY_MS,
          );
          return;
        }
        // `film.updateGuide`: an empty guide is refused as the engine does (S18-T06); otherwise the next revision, source `user`.
        if (m.type === 'film.updateGuide') {
          const md = (m.payload as { markdown?: string } | undefined)?.markdown ?? '';
          if (md.trim() === '') reply({ kind: 'result', id: m.id, ok: false, error: { code: 'invalid_request', message: 'The guide cannot be saved: it is empty', retryable: false, at: 0 } });
          else {
            seed.guide = { markdown: md.trim() + '\n', rev: (seed.guide?.rev ?? 0) + 1, source: 'user', state: 'ready' };
            reply({ kind: 'result', id: m.id, ok: true, data: { rev: seed.guide.rev } });
          }
          return;
        }
        // The DL-99 report flow (S20-T07): the note is stored, Claude "analyses" it after a delay so the loader shows, then Regenerate.
        if (m.type === 'take.reportIssue') {
          const takeId = (m.payload as { takeId?: string } | undefined)?.takeId ?? '';
          reported.set(REPORTED_ISSUE_ID, takeId);
          reply({ kind: 'result', id: m.id, ok: true, data: { issueId: REPORTED_ISSUE_ID } });
          return;
        }
        if (m.type === 'take.analyzeIssue') {
          const issues = seed.takeIssues?.[reported.get((m.payload as { issueId?: string } | undefined)?.issueId ?? '') ?? ''] ?? [];
          setTimeout(() => reply({ kind: 'result', id: m.id, ok: true, data: { issueIds: issues.map((i) => i.id), summary: 'Claude found the issues.' } }), WRITE_PROMPT_DELAY_MS);
          return;
        }
        if (m.type === 'take.revise') {
          reply({ kind: 'result', id: m.id, ok: true, data: { takeId: REVISED_TAKE_ID } });
          return;
        }
        let data: unknown = null;
        if (m.type === 'studio.attach') data = stubAttach(m.payload, commands.length);
        // project.create answers with the new film's id so Home can open it (S17-T04).
        else if (m.type === 'project.create') data = { id: '01FIXTUREFILM0000000000000', name: 'New film', slug: 'new-film', absPath: '/films/new-film', warnings: [] };
        reply({ kind: 'result', id: m.id, ok: true, data });
      } else if (m.kind === 'query') {
        let data: unknown;
        if (m.type === 'transcribe.models') {
          data = { models: FIXTURE_MODELS.map((x) => ({ ...x, state: modelState.get(x.id)?.state ?? 'absent', receivedBytes: modelState.get(x.id)?.receivedBytes ?? 0 })), defaultModelId: 'whisper-small' };
        } else if (m.type === 'transcribe.result') {
          const runId = (m.payload as { runId: string }).runId;
          data = { state: 'done', transcripts: fixtureTranscripts(seed.editorAssembled, runs.get(runId) ?? []) };
        } else data = answerQuery(seed, m.type ?? '', m.payload);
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
