// The live inspector (W24, W25, W27, C3): `R/canvas/design/Inspector.tsx` fed by the selected video card. Header "Sxx · SHyy" and its
// state; Takes (T1, T2, display only; Re-roll and Compare render as drawn and do nothing, U5); Prompt, References (the frozen looks),
// Generation from `take.detail`; Approve take sends `take.approve` and Finalize sends `take.finalize` on the card's current take.
import { useEffect, useMemo, useState } from 'react';
import type { TakeDetailResult } from '@kine/schema';
import { getKine } from '../kine';
import { badgeFor, selectCardView } from '../cards/GenerationCard';
import { Icon } from '../shell/icons';
import { useKine, type KineState } from '../store';
import { sortedScenes } from '../nodes/ScenesNode';
import type { BadgeSpec } from './design/Badge';
import { Inspector, InspectorProp, InspectorPrompt, InspectorSection, InspectorTakes, type TakeThumb } from './design/Inspector';

type Entity = Record<string, unknown>;
const pad2 = (n: number): string => String(n).padStart(2, '0');

export interface InspectorCardData {
  cardId: string;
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

const TAKE_POSTER = 'var(--surface-inset)';

export interface InspectorCardViewProps {
  data: InspectorCardData;
  detail: TakeDetailResult | null;
  busy: boolean;
  error: string | null;
  onApprove: () => void;
  onFinalize: () => void;
}

export function InspectorCardView({ data, detail, busy, error, onApprove, onFinalize }: InspectorCardViewProps) {
  const thumbs: TakeThumb[] = data.takes.map((t) => ({ id: t.id, label: `T${t.number}`, poster: TAKE_POSTER, selected: t.selected }));
  const settings = detail?.request.settings ?? {};
  const duration = detail?.request.durationSec ?? data.duration;
  const seed = settings['seed'];
  const ready = data.state === 'ready';
  return (
    <Inspector
      icon="play"
      title={data.title}
      badge={inspectorBadge(data)}
      actions={
        <>
          <button type="button" className="k-btn k-btn--primary k-btn--sm" disabled={busy || !ready || data.approved} onClick={onApprove}>
            <Icon name="check" size={15} />
            Approve take
          </button>
          <button type="button" className="k-btn k-btn--secondary k-btn--sm" disabled={busy || !ready || !data.approved || data.takeKind !== 'draft'} onClick={onFinalize}>
            Finalize
          </button>
        </>
      }
    >
      <InspectorSection title="Takes">
        <InspectorTakes takes={thumbs} />
        <div style={{ display: 'flex', gap: 8 }}>
          {/* Re-roll and Compare have no specified behavior (U5): drawn, do nothing. */}
          <button type="button" className="k-btn k-btn--secondary k-btn--sm">
            <Icon name="refresh" size={15} />
            Re-roll
          </button>
          <button type="button" className="k-btn k-btn--secondary k-btn--sm">
            Compare
          </button>
        </div>
      </InspectorSection>
      <InspectorSection title="Prompt">
        <InspectorPrompt>{detail?.request.prompt ?? ''}</InspectorPrompt>
      </InspectorSection>
      <InspectorSection title="References">
        {data.references.map((r, i) => (
          <InspectorProp key={`${i}:${r}`} label={`Image${i + 1}`}>
            {r}
          </InspectorProp>
        ))}
      </InspectorSection>
      <InspectorSection title="Generation">
        <InspectorProp label="Model">{detail?.take.modelId ?? data.modelId ?? ''}</InspectorProp>
        <InspectorProp label="Quality">{qualityLabel(data.takeKind, settings)}</InspectorProp>
        <InspectorProp label="Duration">{duration === null ? '' : `${duration} s`}</InspectorProp>
        <InspectorProp label="Seed">{seed === undefined ? '' : <span className="k-code">{String(seed)}</span>}</InspectorProp>
      </InspectorSection>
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

/** The inspector of the selected card; null when the selection is not a card (the caller draws the empty frame). */
export function InspectorLive({ cardId }: { cardId: string }) {
  // The selector returns nested arrays, so it is compared as a string: a new object per store update would loop.
  const key = useKine((s) => JSON.stringify(selectInspectorCard(s, cardId)));
  const data = useMemo(() => JSON.parse(key) as InspectorCardData | null, [key]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
  return <InspectorCardView data={data} detail={detail} busy={busy} error={error} onApprove={() => run('take.approve')} onFinalize={() => run('take.finalize')} />;
}
