import path from 'node:path';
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
    const settings = createSettingsRepo(appDb);
    ctx.provide('settings', settings);
    // DL-101 (1): the Videos folder is the real default destination; never overwrite a stored choice.
    const videos = ctx.paths.videos;
    if (videos !== undefined && path.isAbsolute(videos) && settings.get('lastExportDir') === null) settings.set('lastExportDir', videos);
  },
  stop(ctx) {
    if (ctx.has('appDb')) ctx.get('appDb').close();
  },
});

export default appDbModule;
