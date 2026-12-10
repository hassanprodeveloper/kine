// Registers the engine side of the render-path export on the host RPC (E4-T03a, A-E4-4 (b)).
// The job logic lives in `export-runner.ts`; each method resolves the open project, then the runner answers for the job.
import { defineModule } from '../modules';
import { kineError } from '../errors';

export const exportRenderModule = defineModule({
  id: 'export-render',
  dependsOn: ['project', 'vault', 'media'],
  init(ctx) {
    const rpc = ctx.get('hostRpc');
    const exporter = ctx.get('mediaExport');
    const known = (projectId: string): void => {
      if (ctx.get('projects').current(projectId) === undefined) throw kineError('invalid_request', `Unknown project ${projectId}`, { at: ctx.host.clock.now() });
    };
    rpc.handle('export.renderTarget', ({ projectId, exportId }) => (known(projectId), exporter.renderTarget(projectId, exportId)));
    rpc.handle('export.renderProgress', ({ projectId, exportId, pct }) => {
      known(projectId);
      exporter.renderProgress(projectId, exportId, pct);
      return null;
    });
    rpc.handle('export.renderFinished', async ({ projectId, exportId, ok, message }) => {
      known(projectId);
      await exporter.renderFinished(projectId, exportId, ok, message);
      return null;
    });
  },
});

export default exportRenderModule;
