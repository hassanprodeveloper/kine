// Transcription model store wiring (E8-T01b). Provides `transcribeModels`; touches no network at boot.
import type { EventMap } from '@kine/schema';
import { defineModule } from '../modules';
import { createModelStore, type ModelStore } from './store';

declare module '../modules' {
  interface EngineServices {
    transcribeModels: ModelStore;
  }
}

export const transcribeModule = defineModule({
  id: 'transcribe',
  dependsOn: ['app-stream'],
  init(ctx) {
    ctx.provide(
      'transcribeModels',
      createModelStore({
        userData: ctx.paths.userData,
        emit(e) {
          const events = ctx.get('appEvents');
          events.transaction(
            (fn) => ctx.get('appDb').sqlite.transaction(fn)(),
            () => events.emit([{ type: 'transcribe.model', entityId: e.modelId, data: e as EventMap['transcribe.model'] }]),
          );
        },
      }),
    );
  },
  async stop(ctx) {
    await ctx.get('transcribeModels').stop();
  },
});

export default transcribeModule;
