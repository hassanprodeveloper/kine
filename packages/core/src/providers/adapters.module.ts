import { defineModule } from '../modules';
import { createAdapterRegistry, type AdapterRegistry } from './adapters';

declare module '../modules' {
  interface EngineServices {
    adapters: AdapterRegistry;
  }
}

export const adaptersModule = defineModule({
  id: 'adapters',
  dependsOn: ['catalog'],
  init(ctx) {
    ctx.provide('adapters', createAdapterRegistry(() => ctx.get('catalog')));
  },
});

export default adaptersModule;
