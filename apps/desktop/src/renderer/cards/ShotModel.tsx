// The shot's video-model helpers and the no-model warning row of its details panel (DL-93 (3), A-93, DL-131).
import type { CatalogModelsResult } from '@kine/schema';
import { useEffect, useState } from 'react';
import { getKine } from '../kine';
import type { ModelChipItem } from '../canvas/design/ModelChip';
import { openDestination, useKine, type KineState } from '../store';
import { Button } from '../ui/kit';
import styles from './GenerationCard.module.css';

export interface VideoModelOption {
  id: string;
  name: string;
}

/** The usable video models in catalog order (a model switched off or without a valid key is left out). */
export function usableVideoModels(r: CatalogModelsResult): VideoModelOption[] {
  const usable = new Set(r.availability.filter((a) => a.available).map((a) => a.modelId));
  return r.models.filter((m) => m.modality === 'video' && usable.has(m.id)).map((m) => ({ id: m.id, name: m.displayName }));
}

export interface ShotModelView {
  /** The chip text: "Default · <name>" while the shot has no model of its own. */
  label: string;
  items: ModelChipItem[];
  /** The shot's model is set and is not a usable video model. */
  unusable: boolean;
}

/** The default model DL-93 (1) uses: the film default if usable, else the app default if usable, else the first usable (same order as `resolveVideoModel`). */
export function resolveDefaultModel(models: readonly VideoModelOption[], filmDefault: string | null = null, appDefault: string | null = null): VideoModelOption | undefined {
  for (const id of [filmDefault, appDefault]) {
    if (id === null || id === '') continue;
    const m = models.find((x) => x.id === id);
    if (m !== undefined) return m;
  }
  return models[0];
}

/** The film default: `project.settings.defaultVideoModel` of the open project (the parsed `ProjectSnapshotProjectSchema.settings`). */
export function selectFilmDefault(s: Pick<KineState, 'ui' | 'entities'>): string | null {
  const id = s.ui.projectId;
  const settings = id === null ? undefined : (s.entities['project']?.[id] as { settings?: { defaultVideoModel?: string | null } } | undefined)?.settings;
  return settings?.defaultVideoModel ?? null;
}

/** The film default (open project) and the app default (`settings.defaults.videoModel`). */
export function useDefaultVideoModels(): { film: string | null; app: string | null } {
  const film = useKine(selectFilmDefault);
  const app = useKine((s) => s.app.settings?.defaults.videoModel ?? null);
  return { film, app };
}

/** The chip's default names the model a shot without its own model generates with (DL-93 (1), A-93). */
export function shotModelView(
  models: readonly VideoModelOption[],
  modelId: string | null,
  known: readonly VideoModelOption[] = models,
  filmDefault: string | null = null,
  appDefault: string | null = null,
): ShotModelView {
  const def = resolveDefaultModel(models, filmDefault, appDefault);
  const own = modelId === null ? undefined : models.find((m) => m.id === modelId);
  const items = models.map((m) => ({ id: m.id, name: m.name, isDefault: m.id === def?.id, selected: m.id === modelId }));
  if (modelId === null) return { label: def === undefined ? 'No model' : `Default · ${def.name}`, items, unusable: false };
  if (own !== undefined) return { label: own.name, items, unusable: false };
  return { label: known.find((m) => m.id === modelId)?.name ?? modelId, items, unusable: true };
}

/** DL-93 (3): "Open Providers" only when no video model is usable; otherwise only "Choose model". */
export function warningActions(usableModelCount: number): { chooseModel: boolean; openProviders: boolean } {
  return usableModelCount === 0 ? { chooseModel: false, openProviders: true } : { chooseModel: true, openProviders: false };
}

export interface ShotModelWarningProps {
  /** `shot.model_id` from the store. */
  modelId: string | null;
  /** A `model_unavailable` result of Generate (its message). */
  unavailable: string | null;
}

/**
 * DL-131: the warning row of the shot's details panel (it was the card's model row): the shot's own model is not a usable
 * video model, or Generate was refused with `model_unavailable`. The Model select of the panel's Generation section changes
 * it; Open Providers only when no video model is usable (DL-93 (3)).
 */
export function ShotModelWarning({ modelId, unavailable }: ShotModelWarningProps) {
  const defaults = useDefaultVideoModels();
  const [catalog, setCatalog] = useState<CatalogModelsResult | null>(null);
  useEffect(() => {
    let live = true;
    getKine()
      .query('catalog.models', {}, 'app')
      .then((r) => {
        if (live) setCatalog(r);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  if (catalog === null) return null;
  const models = usableVideoModels(catalog);
  const all = catalog.models.filter((m) => m.modality === 'video').map((m) => ({ id: m.id, name: m.displayName }));
  const view = shotModelView(models, modelId, all, defaults.film, defaults.app);
  const text = unavailable ?? (view.unusable ? `${view.label} is not available. Choose another model.` : null);
  if (text === null) return null;
  return (
    <div data-testid="model-warning" role="alert">
      <span className="caption k-vcard__warn">{text}</span>
      {warningActions(models.length).openProviders ? (
        <div className={styles['actions']}>
          <Button variant="quiet" size="sm" onPress={() => openDestination('providers')}>
            Open Providers
          </Button>
        </div>
      ) : null}
    </div>
  );
}
