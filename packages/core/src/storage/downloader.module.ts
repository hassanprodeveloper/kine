// Engine module `downloader` (Task 1.28): provides the per-project download pool and, when a project
// opens, removes stray `.part` files (10 §4). The tracker (1.27) calls `ctx.get('downloader')`.
import { kineError } from '../errors';
import { defineModule } from '../modules';
import { cleanStrayParts, createDownloader, type Downloader } from './download';
import { createDiskMonitor, freeBytesAt, type DiskMonitor, type PausableTracker } from './disk';

declare module '../modules' {
  interface EngineServices {
    downloader: Downloader;
    diskMonitor: DiskMonitor;
  }
}

export const downloaderModule = defineModule({
  id: 'downloader',
  dependsOn: ['project'],
  init(ctx) {
    const downloader = createDownloader();
    ctx.provide('downloader', downloader);
    const projects = ctx.get('projects');
    // Disk-full pause (10 §11): checked every 60 s while a project is open; the tracker is resolved at call time.
    const open = new Map<string, string>();
    const monitor = createDiskMonitor({
      tracker: () => (ctx.has('tracker') ? (ctx.get('tracker') as unknown as PausableTracker) : undefined),
      freeBytes: async () => {
        const root = [...open.values()][0];
        return root === undefined ? undefined : freeBytesAt(root);
      },
      timers: ctx.host.timers,
    });
    ctx.provide('diskMonitor', monitor);
    // Disk check before each download (10 §11): with the expected size when known (pause under 2 x it).
    // Submits are covered by the tracker pause the monitor sets: a paused tracker's pump submits nothing.
    const download = downloader.download.bind(downloader);
    downloader.download = async (c, i) => {
      if ((await monitor.check(i.expectedBytes)) === 'pause') throw kineError('disk_full', 'Not enough free disk space to download');
      return download(c, i);
    };
    projects.onOpened((p) => {
      if (!p.readOnly) cleanStrayParts(p);
      open.set(p.id, p.root);
      monitor.start();
      void monitor.check();
    });
    projects.onClosed((id) => {
      downloader.abortProject(id);
      open.delete(id);
      if (open.size === 0) monitor.stop();
    });
  },
});

export default downloaderModule;
