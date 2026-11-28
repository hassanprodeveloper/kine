// Engine module `downloader` (Task 1.28): provides the per-project download pool and, when a project
// opens, removes stray `.part` files (10 §4). The tracker (1.27) calls `ctx.get('downloader')`.
import { defineModule } from '../modules';
import { cleanStrayParts, createDownloader, type Downloader } from './download';

declare module '../modules' {
  interface EngineServices {
    downloader: Downloader;
  }
}

export const downloaderModule = defineModule({
  id: 'downloader',
  dependsOn: ['project'],
  init(ctx) {
    const downloader = createDownloader();
    ctx.provide('downloader', downloader);
    const projects = ctx.get('projects');
    projects.onOpened((p) => {
      if (!p.readOnly) cleanStrayParts(p);
    });
    projects.onClosed((id) => downloader.abortProject(id));
  },
});

export default downloaderModule;
