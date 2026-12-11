// Transcription wiring (E8-T01b model store, E8-T01c runner). Provides `transcribeModels` and `transcribeRuns`; touches no network.
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { EventMap } from '@kine/schema';
import { kineError } from '../errors';
import { ffmpegBinaries } from '../media/ffmpeg';
import { defineModule } from '../modules';
import type { OpenProject } from '../project/service';
import { resolveInside } from '../storage/paths';
import { decodeAudio } from './audio';
import { TRANSCRIBE_MODELS } from './models';
import { createTranscribeRunner, type TranscribeRunner } from './runner';
import { createModelStore, type ModelStore } from './store';
import { createWorkerTranscriber, type Transcriber } from './transcriber';

/** One runner per open film; a run in any film blocks the others (one worker, one CPU budget). */
export interface TranscribeRuns {
  forProject(open: OpenProject): TranscribeRunner;
  /** True while any film has a run in flight. */
  busy(): boolean;
}

declare module '../modules' {
  interface EngineServices {
    transcribeModels: ModelStore;
    transcribeRuns: TranscribeRuns;
  }
}

/** The engine bundle is `out/main/chunks/<file>.js`; apps/desktop emits the worker entry at `out/main/transcribe-worker.js` (E8-T01c). */
function defaultWorkerPath(): string {
  const p = resolve(dirname(fileURLToPath(import.meta.url)), '../transcribe-worker.js');
  return p.replace(/app\.asar([\\/])/, 'app.asar.unpacked$1'); // a Worker cannot start from inside the asar
}

let stopRuns: () => Promise<void> = async () => {};

export const transcribeModule = defineModule({
  id: 'transcribe',
  dependsOn: ['app-stream', 'project'],
  init(ctx) {
    const models = createModelStore({
      userData: ctx.paths.userData,
      emit(e) {
        const events = ctx.get('appEvents');
        events.transaction(
          (fn) => ctx.get('appDb').sqlite.transaction(fn)(),
          () => events.emit([{ type: 'transcribe.model', entityId: e.modelId, data: e as EventMap['transcribe.model'] }]),
        );
      },
    });
    ctx.provide('transcribeModels', models);

    const bins = ffmpegBinaries(ctx.paths.resources, process.platform, process.arch);
    const transcribers = new Map<string, Transcriber & { stop(): void }>();
    const transcriberFor = (modelId: string): Transcriber => {
      let t = transcribers.get(modelId);
      if (!t) {
        const m = TRANSCRIBE_MODELS.find((x) => x.id === modelId);
        if (!m) throw kineError('invalid_request', 'Unknown transcription model');
        t = createWorkerTranscriber({ modelDir: join(ctx.paths.userData, 'models', 'transcribe', m.id, m.revision), workerPath: defaultWorkerPath() });
        transcribers.set(modelId, t);
      }
      return t;
    };

    const runners = new Map<string, TranscribeRunner>();
    stopRuns = async (): Promise<void> => {
      await Promise.all([...runners.values()].map((r) => r.stop()));
      for (const t of transcribers.values()) t.stop();
    };
    ctx.provide('transcribeRuns', {
      busy: () => [...runners.values()].some((r) => r.isActive()),
      forProject(open) {
        let r = runners.get(open.id);
        if (r) return r;
        r = createTranscribeRunner({
          checkAsset(assetId) {
            const row = open.db.sqlite.prepare('SELECT kind, state FROM asset WHERE id = ?').get(assetId) as { kind: string; state: string } | undefined;
            if (row === undefined || row.state !== 'ready' || (row.kind !== 'audio' && row.kind !== 'video')) throw kineError('invalid_request', `asset_not_ready: ${assetId}`);
          },
          modelReady: (id) => models.list().some((m) => m.id === id && m.state === 'ready'),
          async decode(assetId, signal) {
            const row = open.db.sqlite.prepare('SELECT rel_path FROM asset WHERE id = ?').get(assetId) as { rel_path: string } | undefined;
            if (row === undefined) throw kineError('invalid_request', `asset_not_ready: ${assetId}`);
            if (!existsSync(bins.ffmpeg) || !existsSync(bins.ffprobe)) throw kineError('invalid_request', 'ffmpeg is not available');
            return decodeAudio({ process: ctx.host.process, ffmpegPath: bins.ffmpeg, ffprobePath: bins.ffprobe, tempDir: ctx.paths.temp }, resolveInside(open.root, row.rel_path), signal);
          },
          transcriber: transcriberFor,
          now: () => ctx.now(),
          emit(e) {
            // Persisted like transcribe.model: the volatile list is closed (A-E8-T01c-2). No segments in the event (A-E0-8).
            try {
              open.tx(() => open.events.emit([{ type: 'transcribe.progress', entityId: e.runId, data: e }]));
            } catch {
              // a film closed mid-run must not fail the run
            }
          },
        });
        runners.set(open.id, r);
        return r;
      },
    });
  },
  async stop(ctx) {
    await stopRuns();
    await ctx.get('transcribeModels').stop();
  },
});

export default transcribeModule;
