// The live inspector (W24, W25, W27, C3): `R/canvas/design/Inspector.tsx` fed by the selected video card. Header "Sxx · SHyy" and its
// state; Takes (T1, T2, display only; Re-roll and Compare render as drawn and do nothing, U5); Prompt, References (the frozen looks),
// Generation from `take.detail`; Approve take sends `take.approve` and Finalize sends `take.finalize` on the card's current take.
import { useEffect, useMemo, useState } from 'react';
import type { CatalogModelsResult, ModelManifest, TakeDetailResult } from '@kine/schema';
import { getKine } from '../kine';
import { badgeFor, selectCardView } from '../cards/GenerationCard';
import { Icon } from '../shell/icons';
import { Button, Dialog, Modal, Select, SelectItem } from '../ui/kit';
import TakeCompare from '../overlay/TakeCompare';
import { useKine, type KineState } from '../store';
import { sortedScenes } from '../nodes/ScenesNode';
import { resolveDefaultModel, useDefaultVideoModels, usableVideoModels, type VideoModelOption } from '../cards/ShotModel';
import type { BadgeSpec } from './design/Badge';
import { GenerationForm } from './GenerationForm';
import { ShotCutsLive } from './ShotCutsLive';
import { ShotLookPicker } from './ShotLookPicker';
import { ShotPromptLive } from './ShotPromptLive';
import { ShotIssuesLive } from './ShotIssuesLive';
import { ShotGenerateLive, ShotVideoLive } from './ShotVideoLive';
import { Inspector, InspectorProp, InspectorPrompt, InspectorSection, InspectorTakes, type TakeThumb } from './design/Inspector';

/** Icon buttons wrap their label in a span: the kit Button treats a lone svg child as icon-only (K/Button.css `:has(> svg:only-child)`), fixing its width.
 * Button labels stay on one line, as the handoff button (bundle.css:9). */
const NOWRAP = { whiteSpace: 'nowrap' } as const;

type Entity = Record<string, unknown>;
const pad2 = (n: number): string => String(n).padStart(2, '0');

export interface InspectorCardData {
  cardId: string;
  shotId: string;
  /** The shot's own settings (`shot.settings_json`). */
  shotSettings: Record<string, string | number | boolean>;
  takeId: string;
  title: string;
  state: string;
  approved: boolean;
  takeKind: string;
  takes: { id: string; number: number; selected: boolean }[];
  /** "Subject · Look" per frozen look, in subject id order. */
  references: string[];
  duration: number | null;
  modelId: string | null;
}

function parseSettings(raw: unknown): Record<string, string | number | boolean> {
  if (typeof raw !== 'string') return {};
  try {
    const v = JSON.parse(raw) as unknown;
    return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, string | number | boolean>) : {};
  } catch {
    return {};
  }
}

/** What the inspector reads from the store for one card; primitives and small arrays only, compared shallowly by `useShallow`. */
export function selectInspectorCard(s: KineState, cardId: string): InspectorCardData | null {
  const card = s.entities['cards']?.[cardId] as Entity | undefined;
  if (card === undefined) return null;
  const view = selectCardView(s, cardId);
  const shot = typeof card['shot_id'] === 'string' ? (s.entities['shots']?.[card['shot_id']] as Entity | undefined) : undefined;
  const scenes = sortedScenes(s.entities['scenes']);
  const sceneIdx = scenes.findIndex((sc) => sc.id === shot?.['scene_id']);
  const title =
    shot === undefined ? '' : `${sceneIdx < 0 ? 'S' : `S${pad2(sceneIdx + 1)}`} · ${typeof shot['folder_name'] === 'string' ? shot['folder_name'] : ''}`;
  const takes = Object.entries(s.entities['takes'] ?? {})
    .map(([id, t]) => ({ id, number: (t as Entity)['number'] as number, cardId: (t as Entity)['card_id'] }))
    .filter((t) => t.cardId === cardId && typeof t.number === 'number')
    .sort((a, b) => a.number - b.number)
    .map((t) => ({ id: t.id, number: t.number, selected: t.id === card['selected_take_id'] }));
  const refs = Object.values(s.entities['shotLooks'] ?? {})
    .map((r) => r as Entity)
    .filter((r) => r['shot_id'] === card['shot_id'])
    .sort((a, b) => String(a['subject_id']).localeCompare(String(b['subject_id'])))
    .map((r) => {
      const subject = (s.entities['subjects']?.[r['subject_id'] as string] as Entity | undefined)?.['name'];
      const look = (s.entities['looks']?.[r['look_id'] as string] as Entity | undefined)?.['name'];
      return [subject, look].filter((x): x is string => typeof x === 'string').join(' · ');
    });
  const take = s.entities['takes']?.[view.takeId] as Entity | undefined;
  return {
    cardId,
    shotId: typeof card['shot_id'] === 'string' ? card['shot_id'] : '',
    shotSettings: parseSettings(shot?.['settings_json']),
    takeId: view.takeId,
    title,
    state: view.state,
    approved: view.approved,
    takeKind: view.takeKind,
    takes,
    references: refs,
    duration: typeof shot?.['duration_sec'] === 'number' ? shot['duration_sec'] : null,
    modelId: typeof take?.['model_id'] === 'string' ? take['model_id'] : typeof shot?.['model_id'] === 'string' ? shot['model_id'] : null,
  };
}

/** The state badge of the header: Approved, else the card badge in the design's tones (accent is the brand tone). */
export function inspectorBadge(d: Pick<InspectorCardData, 'state' | 'approved'>): BadgeSpec {
  if (d.approved) return { tone: 'success', icon: 'check', label: 'Approved' };
  const b = badgeFor({ state: d.state, pauseReason: '', errorMessage: '', pct: null, selected: false, takeCount: 0 });
  return { tone: b.tone === 'accent' ? 'brand' : b.tone, icon: b.icon, label: b.text };
}

/** "Draft · 480p · 16:9" from the take kind and its settings; unknown parts are left out. */
export function qualityLabel(kind: string, settings: Record<string, string | number | boolean>): string {
  const kindWord = kind === 'draft' ? 'Draft' : kind === 'final' ? 'Final' : '';
  return [kindWord, settings['resolution'], settings['ratio']].filter((x) => x !== '' && x !== undefined).join(' · ');
}

/** The manifest of the resolved default video model, for a shot with no model of its own. */
function resolveDefaultModelManifest(catalog: CatalogModelsResult, defaults?: { film: string | null; app: string | null }): ModelManifest | undefined {
  const def = resolveDefaultModel(usableVideoModels(catalog), defaults?.film ?? null, defaults?.app ?? null);
  return def === undefined ? undefined : catalog.models.find((m) => m.id === def.id);
}

const TAKE_POSTER = 'var(--surface-inset)';

export interface InspectorCardViewProps {
  data: InspectorCardData;
  /** `catalog.models`; null until loaded (the Model row then shows the id read-only). */
  catalog?: CatalogModelsResult | null;
  /** DL-93 (1): the film and app default video model ids (null = none set); the Default option names the resolved one. */
  defaults?: { film: string | null; app: string | null };
  onModel?: (modelId: string) => void;
  onSetting?: (key: string, value: string | number | boolean) => void;
  detail: TakeDetailResult | null;
  busy: boolean;
  error: string | null;
  onApprove: () => void;
  onFinalize: () => void;
  /** Re-roll: the same request as a new take (`card.generate`). Omitted = drawn disabled (markup tests, fixtures). */
  onReroll?: () => void;
  /** Compare: the newest take beside the current one. */
  onCompare?: () => void;
}

/** What Compare shows: the newest take against the selected one, or against the one before it when the newest is selected. Null with fewer than two takes. */
export function comparePair(takes: readonly { id: string; number: number; selected: boolean }[]): { next: string; current: string } | null {
  if (takes.length < 2) return null;
  const sorted = [...takes].sort((a, b) => a.number - b.number);
  const latest = sorted[sorted.length - 1]!;
  const current = latest.selected ? sorted[sorted.length - 2]! : (sorted.find((t) => t.selected) ?? sorted[sorted.length - 2]!);
  return { next: latest.id, current: current.id };
}

/** Takes in these states can be generated again. */
const REROLL_STATES: ReadonlySet<string> = new Set(['ready', 'cancelled', 'lost']);

/** The inspector's empty-model option: "Default · <name>" once the resolved default is known (DL-93 (1)). */
export function defaultOptionLabel(models: readonly VideoModelOption[], defaults?: { film: string | null; app: string | null }): string {
  const def = resolveDefaultModel(models, defaults?.film ?? null, defaults?.app ?? null);
  return def === undefined ? 'Default' : `Default · ${def.name}`;
}

export function InspectorCardView({ data, catalog = null, defaults, onModel, onSetting, detail, busy, error, onApprove, onFinalize, onReroll, onCompare }: InspectorCardViewProps) {
  const thumbs: TakeThumb[] = data.takes.map((t) => ({ id: t.id, label: `T${t.number}`, poster: TAKE_POSTER, selected: t.selected }));
  const settings = detail?.request.settings ?? {};
  const duration = detail?.request.durationSec ?? data.duration;
  const seed = settings['seed'];
  const ready = data.state === 'ready';
  const modelId = data.modelId ?? detail?.take.modelId ?? '';
  const models: VideoModelOption[] = catalog === null ? [] : usableVideoModels(catalog);
  const manifest = catalog === null ? undefined : catalog.models.find((m) => m.id === modelId && m.modality === 'video') ?? resolveDefaultModelManifest(catalog, defaults);
  const options = models.some((m) => m.id === modelId) || modelId === '' ? models : [{ id: modelId, name: modelId }, ...models];
  const formSettings = { ...settings, ...data.shotSettings };
  return (
    <Inspector
      icon="play"
      title={data.title}
      badge={inspectorBadge(data)}
      actions={
        <>
          {data.shotId === '' ? null : <ShotGenerateLive cardId={data.cardId} />}
          <Button variant="primary" size="sm" style={NOWRAP} isDisabled={busy || !ready || data.approved} onPress={onApprove}>
            <Icon name="check" size={15} />
            <span>Approve take</span>
          </Button>
          <Button variant="secondary" size="sm" style={NOWRAP} isDisabled={busy || !ready || !data.approved || data.takeKind !== 'draft'} onPress={onFinalize}>
            Finalize
          </Button>
        </>
      }
    >
      {data.shotId === '' ? null : <ShotIssuesLive cardId={data.cardId} />}
      {data.shotId === '' ? null : <ShotVideoLive cardId={data.cardId} />}
      <InspectorSection title="Takes">
        <InspectorTakes takes={thumbs} />
        <div style={{ display: 'flex', gap: 8 }}>
          <Button variant="secondary" size="sm" style={NOWRAP} isDisabled={busy || onReroll === undefined || !REROLL_STATES.has(data.state)} onPress={onReroll}>
            <Icon name="refresh" size={15} />
            <span>Re-roll</span>
          </Button>
          <Button variant="secondary" size="sm" style={NOWRAP} isDisabled={onCompare === undefined || comparePair(data.takes) === null} onPress={onCompare}>
            Compare
          </Button>
        </div>
      </InspectorSection>
      <InspectorSection title="Prompt">
        <InspectorPrompt>{detail?.request.prompt ?? ''}</InspectorPrompt>
      </InspectorSection>
      {data.shotId === '' ? null : <ShotPromptLive shotId={data.shotId} />}
      <InspectorSection title="References">
        {data.references.map((r, i) => (
          <InspectorProp key={`${i}:${r}`} label={`Image${i + 1}`}>
            {r}
          </InspectorProp>
        ))}
      </InspectorSection>
      <InspectorSection title="Generation">
        {catalog === null ? (
          <InspectorProp label="Model">{modelId}</InspectorProp>
        ) : (
          <InspectorProp label="Model">
            <Select aria-label="Model" style={{ width: '100%' }} selectedKey={modelId} onSelectionChange={(k) => onModel?.(String(k))}>
              {modelId === '' ? <SelectItem id="">{defaultOptionLabel(models, defaults)}</SelectItem> : null}
              {options.map((m) => (
                <SelectItem key={m.id} id={m.id}>
                  {m.name}
                </SelectItem>
              ))}
            </Select>
          </InspectorProp>
        )}
        {manifest === undefined ? null : <GenerationForm manifest={manifest} settings={formSettings} onChange={(k, v) => onSetting?.(k, v)} />}
        <InspectorProp label="Quality">{qualityLabel(data.takeKind, settings)}</InspectorProp>
        <InspectorProp label="Duration">{duration === null ? '' : `${duration} s`}</InspectorProp>
        <InspectorProp label="Seed">{seed === undefined ? '' : <span className="k-code">{String(seed)}</span>}</InspectorProp>
      </InspectorSection>
      {data.shotId === '' ? null : <ShotLookPicker shotId={data.shotId} />}
      {data.shotId === '' ? null : <ShotCutsLive shotId={data.shotId} />}
      {error !== null && (
        <div role="alert" className="k-section">
          {error}
        </div>
      )}
    </Inspector>
  );
}

/** `take.detail` of one take, refetched when the take or its state changes; null while loading or on failure. */
function useTakeDetail(takeId: string, state: string): TakeDetailResult | null {
  const projectId = useKine((s) => s.ui.projectId);
  const [detail, setDetail] = useState<{ takeId: string; value: TakeDetailResult } | null>(null);
  useEffect(() => {
    if (projectId === null || takeId === '') return;
    let cancelled = false;
    getKine()
      .query('take.detail', { takeId }, `project:${projectId}`)
      .then((value) => {
        if (!cancelled) setDetail({ takeId, value });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [projectId, takeId, state]);
  return detail?.takeId === takeId ? detail.value : null;
}

function useCatalog(): CatalogModelsResult | null {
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
  return catalog;
}

const message = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** The model every shot of the scene uses: `'mixed'` when they differ, `''` when the scene has no shots. */
export function sharedShotModel(shots: Record<string, unknown> | undefined, sceneId: string): string {
  const ids = new Set<string>();
  for (const h of Object.values(shots ?? {}) as { scene_id?: string; model_id?: string | null }[]) if (h.scene_id === sceneId) ids.add(h.model_id ?? '');
  if (ids.size === 0) return '';
  return ids.size === 1 ? [...ids][0]! : 'mixed';
}

/** The inspector of a selected Shots node (DL-93): one "Model for all shots" select → `shot.updateMany`. */
export function InspectorShotsNode({ nodeId }: { nodeId: string }) {
  const projectId = useKine((s) => s.ui.projectId);
  const sceneId = useKine((s) => (s.entities['nodes']?.[nodeId] as { type?: string; ref_id?: string | null } | undefined)?.ref_id ?? null);
  const isShots = useKine((s) => (s.entities['nodes']?.[nodeId] as { type?: string } | undefined)?.type === 'shots');
  const title = useKine((s) => {
    const i = sortedScenes(s.entities['scenes']).findIndex((x) => x.id === sceneId);
    return i < 0 ? 'Shots' : `S${pad2(i + 1)} · Shots`;
  });
  const current = useKine((s) => (sceneId === null ? '' : sharedShotModel(s.entities['shots'], sceneId)));
  const catalog = useCatalog();
  const [error, setError] = useState<string | null>(null);
  if (!isShots || sceneId === null) return <aside className="k-inspector" style={{ flex: 'none' }} aria-label="Inspector" />;
  const models = catalog === null ? [] : usableVideoModels(catalog);
  // The scene's current model stays visible even when it is no longer usable (e.g. its key was removed).
  const listed = current === '' || current === 'mixed' || models.some((m) => m.id === current) ? models : [{ id: current, name: current }, ...models];
  const pick = (modelId: string): void => {
    if (projectId === null || modelId === '' || modelId === 'mixed') return;
    setError(null);
    getKine()
      .command('shot.updateMany', { sceneId, modelId }, `project:${projectId}`)
      .catch((err: unknown) => setError(message(err)));
  };
  return (
    <Inspector icon="play" title={title} badge={{ tone: 'neutral', icon: null, label: 'Shots' }}>
      <InspectorSection title="Generation">
        <InspectorProp label="Model for all shots">
          <Select aria-label="Model for all shots" style={{ width: '100%' }} selectedKey={current} isDisabled={models.length === 0} onSelectionChange={(k) => pick(String(k))}>
            {current === '' && <SelectItem id="">Choose a model</SelectItem>}
            {current === 'mixed' && <SelectItem id="mixed">Mixed models</SelectItem>}
            {listed.map((m) => (
              <SelectItem key={m.id} id={m.id}>
                {m.name}
              </SelectItem>
            ))}
          </Select>
        </InspectorProp>
      </InspectorSection>
      {error !== null && (
        <div role="alert" className="k-section">
          {error}
        </div>
      )}
    </Inspector>
  );
}

/** The inspector of the selected card; null when the selection is not a card (the caller draws the empty frame). */
export function InspectorLive({ cardId }: { cardId: string }) {
  // The selector returns nested arrays, so it is compared as a string: a new object per store update would loop.
  const key = useKine((s) => JSON.stringify(selectInspectorCard(s, cardId)));
  const data = useMemo(() => JSON.parse(key) as InspectorCardData | null, [key]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const catalog = useCatalog();
  const defaults = useDefaultVideoModels();
  const projectId = useKine((s) => s.ui.projectId);
  const [compare, setCompare] = useState<{ next: TakeDetailResult; current: TakeDetailResult } | null>(null);
  const [compareBusy, setCompareBusy] = useState(false);
  const detail = useTakeDetail(data?.takeId ?? '', `${data?.state ?? ''}:${data?.approved === true}`);
  if (data === null) return <aside className="k-inspector" style={{ flex: 'none' }} aria-label="Inspector" />;
  const run = (name: 'take.approve' | 'take.finalize'): void => {
    setBusy(true);
    setError(null);
    getKine()
      .command(name, { takeId: data.takeId })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setBusy(false));
  };
  const update = (payload: { modelId?: string; settings?: Record<string, unknown> }): void => {
    if (projectId === null) return;
    setError(null);
    getKine()
      .command('shot.update', { shotId: data.shotId, ...payload }, `project:${projectId}`)
      .catch((err: unknown) => setError(message(err)));
  };
  const stream = `project:${projectId ?? ''}` as const;
  const reroll = (): void => {
    setBusy(true);
    setError(null);
    getKine()
      .command('card.generate', { cardId: data.cardId }, stream)
      .catch((err: unknown) => setError(message(err)))
      .finally(() => setBusy(false));
  };
  const openCompare = (): void => {
    const pair = comparePair(data.takes);
    if (pair === null || projectId === null) return;
    setError(null);
    const q = (takeId: string) => getKine().query('take.detail', { takeId }, stream);
    Promise.all([q(pair.next), q(pair.current)])
      .then(([next, current]) => setCompare({ next, current }))
      .catch((err: unknown) => setError(message(err)));
  };
  const accept = (): void => {
    if (compare === null) return;
    setCompareBusy(true);
    getKine()
      .command('take.select', { takeId: compare.next.take.id }, stream)
      .then(() => setCompare(null))
      .catch((err: unknown) => setError(message(err)))
      .finally(() => setCompareBusy(false));
  };
  return (
    <>
    <InspectorCardView
      data={data}
      catalog={catalog}
      defaults={defaults}
      onModel={(modelId) => update({ modelId })}
      onSetting={(key, value) => update({ settings: { [key]: value } })}
      detail={detail} busy={busy}
      error={error}
      onApprove={() => run('take.approve')}
      onFinalize={() => run('take.finalize')}
      onReroll={reroll}
      onCompare={openCompare}
    />
    <Modal isOpen={compare !== null} isDismissable onOpenChange={(o) => (o ? undefined : setCompare(null))}>
      <Dialog aria-label="Compare takes" data-testid="take-compare-dialog">
        {compare === null ? null : <TakeCompare projectId={projectId ?? ''} next={compare.next} current={compare.current} busy={compareBusy} error={error} onKeep={() => setCompare(null)} onAccept={accept} />}
      </Dialog>
    </Modal>
    </>
  );
}
