// Registers the engine side of `media.resolve` on the host RPC (Q-1-29, 1.30).
import { defineModule } from '../modules';
import { createMediaResolver, type MediaResolver } from './resolve';

declare module '../modules' {
  interface EngineServices {
    mediaResolver: MediaResolver;
  }
}

export const mediaResolveModule = defineModule({
  id: 'media-resolve',
  dependsOn: ['project', 'vault'],
  init(ctx) {
    const resolver = createMediaResolver({ projects: ctx.get('projects') });
    ctx.provide('mediaResolver', resolver);
    ctx.get('hostRpc').handle('media.resolve', ({ projectId, assetId, variant }) => resolver.resolve(projectId, assetId, variant));
  },
  stop(ctx) {
    if (ctx.has('mediaResolver')) ctx.get('mediaResolver').dispose();
  },
});

export default mediaResolveModule;
