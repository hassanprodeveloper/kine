import { defineModule } from '../modules';
import { openAppDb, type AppDb } from './db';
import { createSettingsRepo, type SettingsRepo } from './settings';

declare module '../modules' {
  interface EngineServices {
    appDb: AppDb;
    settings: SettingsRepo;
  }
}

export const appDbModule = defineModule({
  id: 'app-db',
  init(ctx) {
    const appDb = openAppDb(ctx.paths, { nativeBinding: ctx.boot.nativeBinding });
    ctx.provide('appDb', appDb);
    ctx.provide('settings', createSettingsRepo(appDb));
  },
  stop(ctx) {
    if (ctx.has('appDb')) ctx.get('appDb').close();
  },
});

export default appDbModule;
