// Studio library engine module (16 §4, §8): opens `<films root>/_studio/` at engine start (idempotent) and keeps its id,
// so the app-stream query `studio.library` can tell the Home renderer which `project:<id>` stream carries `studio.*`.
import { join } from 'node:path';
import { defineModule } from '../modules';
import { ensureStudioLibrary } from './library';

declare module '../modules' {
  interface EngineServices {
    /** The Studio library's project id (16 §8). */
    studioLibraryId: string;
  }
}

export const studioLibraryModule = defineModule({
  id: 'studio-library',
  dependsOn: ['app-db', 'project'],
  init(ctx) {
    const id = ensureStudioLibrary(
      {
        appDb: ctx.get('appDb'),
        projects: ctx.get('projects'),
        clock: ctx.host.clock,
        migrationsFolder: join(ctx.paths.migrations, 'project'),
        nativeBinding: ctx.boot.nativeBinding,
      },
      ctx.paths.projectsRoot,
    );
    ctx.provide('studioLibraryId', id);
  },
});

export default studioLibraryModule;
