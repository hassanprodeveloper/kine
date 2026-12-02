// DL-93 (1): the video model a shot generates with. One function, used by card.generate, the shot.create duration
// check and the shots node-work `models()` (scene.generateVideos, node.retry).
import type { ModelManifest } from '@kine/schema';
import { kineError, KineErrorException } from '../errors';

export interface VideoModelInput {
  /** `shot.model_id`: used as chosen. */
  shotModelId: string | null | undefined;
  /** `project.settings_json.defaultVideoModel`. */
  projectDefault: string | null | undefined;
  /** `settings.defaults.videoModel`. */
  appDefault: string | null | undefined;
  catalog: { models(): ModelManifest[]; get(id: string): ModelManifest | undefined };
  /** Ids of the models `catalog.availability(...)` reports usable. */
  usable: ReadonlySet<string>;
}

/** shot model, else film default, else app default, else the first usable video manifest in catalog order. */
export function resolveVideoModel(i: VideoModelInput): ModelManifest {
  const shot = i.shotModelId;
  if (shot !== null && shot !== undefined && shot !== '') {
    const m = i.catalog.get(shot);
    if (m === undefined || m.modality !== 'video' || !i.usable.has(m.id)) {
      throw kineError('model_unavailable', `${m?.displayName ?? shot} is not available. Choose another model.`);
    }
    return m;
  }
  for (const id of [i.projectDefault, i.appDefault]) {
    if (id === null || id === undefined || id === '') continue;
    const m = i.catalog.get(id);
    if (m !== undefined && m.modality === 'video' && i.usable.has(m.id)) return m;
  }
  const first = i.catalog.models().find((m) => m.modality === 'video' && i.usable.has(m.id));
  if (first === undefined) throw kineError('model_unavailable', 'No video model is available. Add a video provider in Providers.');
  return first;
}

/** The slice of the engine the resolver needs; `HandlerCtx.engine` satisfies it. */
interface EngineLike {
  get(k: 'catalog'): import('../catalog').Catalog;
  get(k: 'settings'): { get(k: 'defaults'): { videoModel: string | null }; get(k: 'models.disabled'): string[] };
  get(k: 'credentials'): { list(): Parameters<import('../catalog').Catalog['availability']>[0] };
  has(k: string): boolean;
}

/** Resolves for the open film: reads `defaultVideoModel` from `project.settings_json` and the usable set from the saved keys. */
export function resolveVideoModelFor(
  engine: unknown,
  sqlite: { prepare(sql: string): { get(): unknown } },
  shotModelId: string | null | undefined,
): ModelManifest {
  const e = engine as EngineLike;
  const catalog = e.get('catalog');
  const settings = e.get('settings');
  const credentials = e.has('credentials') ? e.get('credentials').list() : [];
  const usable = new Set(
    catalog
      .availability(credentials, settings.get('models.disabled'))
      .filter((a) => a.available)
      .map((a) => a.modelId),
  );
  const row = sqlite.prepare('SELECT settings_json AS s FROM project').get() as { s: string } | undefined;
  const projectDefault = (JSON.parse(row?.s ?? '{}') as { defaultVideoModel?: string | null }).defaultVideoModel;
  return resolveVideoModel({ shotModelId, projectDefault, appDefault: settings.get('defaults').videoModel, catalog, usable });
}

/** For node-work `models()`: the resolved model, or null when none is usable. */
export function resolveVideoModelOrNull(engine: unknown, sqlite: Parameters<typeof resolveVideoModelFor>[1]): ModelManifest | null {
  try {
    return resolveVideoModelFor(engine, sqlite, null);
  } catch (e) {
    if (e instanceof KineErrorException && e.kine.code === 'model_unavailable') return null;
    throw e;
  }
}
