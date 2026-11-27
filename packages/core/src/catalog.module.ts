// Engine module `catalog`: loads and validates model manifests at boot (Q-1-21).
import { createCatalog, type Catalog } from './catalog';
import { defineModule } from './modules';

declare module './modules' {
  interface EngineServices {
    catalog: Catalog;
  }
}

declare global {
  interface ImportMeta {
    glob(pattern: string, options: { eager: true }): Record<string, unknown>;
  }
}

export const catalogModules = import.meta.glob('./providers/*/models/*.ts', {
  eager: true,
});

export const catalogModule = defineModule({
  id: 'catalog',
  init(ctx) {
    ctx.provide('catalog', createCatalog(catalogModules));
  },
});

export default catalogModule;
