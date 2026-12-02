// Element side panel (DL-71, W12, W13, G2, R7): `k-detail` (420 px) of the pressed Elements card, tabs Looks · Details · Scenes.
// Looks = the looks of the subject (sheet image, chips, add-variant menu, generate / upload panels, Lock, identity; the failed
// sheet card's Retry is the card's own `attempt.retry`); Details = the subject fields form (`subject.update`); Scenes = the
// scenes that use the subject, as `k-srow` rows. Instant (M8). Closed by `select(null)`: the close button and Esc.
import { useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { panToNode } from '../canvas/live/focus';
import { getKine } from '../kine';
import { Icon } from '../shell/icons';
import { kineStore, select, useKine, type KineState } from '../store';
import { pressKey } from '../ui/pressKey';
import { Badge, Button } from '../ui';
import { Dialog } from './Dialog';
import { LookList } from './LookList';
import { lookIdsKey } from './select';
import { SubjectFieldsForm, type StoredFields, type SubjectPatch } from './SubjectFieldsForm';

export type Tab = 'looks' | 'details' | 'scenes';
const TABS: readonly (readonly [Tab, string])[] = [['looks', 'Looks'], ['details', 'Details'], ['scenes', 'Scenes']];

/** Column inside a tab: the node body's rhythm with panel tokens. */
const COLUMN = { display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' } as const;

export interface SceneUse {
  id: string;
  no: string;
  title: string;
}

/** Scenes that use the subject, in scene order: a `scene_subject` row (characters, props) or the scene's location (DL-70). */
export function scenesOfSubject(s: KineState, subjectId: string): SceneUse[] {
  const scenes = Object.entries(s.entities['scenes'] ?? {}) as [string, { order_key?: string; slugline?: string | null; location_subject_id?: string | null }][];
  const ordered = scenes.filter(([, r]) => typeof r.order_key === 'string').sort(([ai, a], [bi, b]) => (a.order_key! < b.order_key! ? -1 : a.order_key! > b.order_key! ? 1 : ai < bi ? -1 : 1));
  const linked = new Set<string>();
  for (const r of Object.values(s.entities['sceneSubjects'] ?? {}) as { sceneId?: string; subjectId?: string }[]) if (r.subjectId === subjectId && r.sceneId !== undefined) linked.add(r.sceneId);
  const out: SceneUse[] = [];
  ordered.forEach(([id, r], i) => {
    if (!linked.has(id) && r.location_subject_id !== subjectId) return;
    out.push({ id, no: `S${String(i + 1).padStart(2, '0')}`, title: r.slugline != null && r.slugline.trim() !== '' ? r.slugline : 'Missing slugline' });
  });
  return out;
}

/** Press a row: the scene opens its panel and the canvas pans to the Scenes node (its row lives there). */
export function openSceneFromElement(sceneId: string): void {
  select({ kind: 'scene', id: sceneId });
  const nodes = Object.entries(kineStore.getState().entities['nodes'] ?? {}) as [string, { type?: string }][];
  const scenesNode = nodes.find(([, n]) => n.type === 'scenes');
  if (scenesNode !== undefined) panToNode(scenesNode[0]);
}

function ScenesTab({ subjectId }: { subjectId: string }) {
  // A primitive selector result: an array of fresh objects is never shallow-equal and loops the store subscription.
  const usesKey = useKine((s: KineState) => JSON.stringify(scenesOfSubject(s, subjectId)));
  const uses = useMemo(() => JSON.parse(usesKey) as SceneUse[], [usesKey]);
  if (uses.length === 0) return <div className="k-node__line">Not used in any scene yet</div>;
  return (
    <div data-testid="element-scenes">
      {uses.map((u) => (
        <div key={u.id} className="k-srow" data-scene={u.id} role="button" tabIndex={0} onClick={() => openSceneFromElement(u.id)} onKeyDown={(e) => pressKey(e, () => openSceneFromElement(u.id))}>
          <span className="k-srow__no">{u.no}</span>
          <div className="k-srow__main">
            <div className="k-srow__title">{u.title}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

function DetailsTab({ projectId, subjectId }: { projectId: string; subjectId: string }) {
  const name = useKine((s) => (s.entities['subjects']?.[subjectId] as { name?: string } | undefined)?.name ?? '');
  const kind = useKine((s) => (s.entities['subjects']?.[subjectId] as { kind?: string } | undefined)?.kind ?? '');
  const fields = useKine((s) => (s.entities['subjects']?.[subjectId] as { fields?: StoredFields } | undefined)?.fields);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (patch: SubjectPatch): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      await getKine().command('subject.update', { subjectId, ...patch }, `project:${projectId}`);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return <SubjectFieldsForm kind={kind} name={name} fields={fields} busy={busy} error={error} onSave={save} />;
}

/** The look the Looks tab shows: the picked one when it still exists, else the first (the default, created first). */
export function shownLook(ids: readonly string[], picked: string): string {
  return ids.includes(picked) ? picked : (ids[0] ?? '');
}

/** DL-80: the `default` look is never removed. */
export const isDefaultLook = (look: { slug?: string } | undefined): boolean => look?.slug === 'default';

export interface RemoveLookDialogProps {
  name: string;
  busy: boolean;
  onCancel(): void;
  onRemove(): void;
}

/** `k-dialog` confirm (reference/scene-approve-confirm.html pattern, A-85). */
export function RemoveLookDialogView(p: RemoveLookDialogProps) {
  return (
    <>
      <p className="k-dialog__text">{`Remove ${p.name}? Its sheet images stay in the project folder.`}</p>
      <div className="k-dialog__actions">
        <Button variant="secondary" onClick={p.onCancel}>
          Cancel
        </Button>
        <Button variant="primary" disabled={p.busy} onClick={p.onRemove}>
          Remove
        </Button>
      </div>
    </>
  );
}

/** The button row under the shown look (A-85): Remove look for a non-default look; a refusal shows inline under it. */
function RemoveLookRow({ projectId, lookId, onRemoved }: { projectId: string; lookId: string; onRemoved(): void }) {
  const look = useKine((s) => s.entities['looks']?.[lookId] as { slug?: string; name?: string } | undefined);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (look === undefined || isDefaultLook(look)) return null;
  const name = look.name ?? '';
  const remove = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await getKine().command('look.delete', { lookId }, `project:${projectId}`);
      onRemoved();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  };
  return (
    <div data-testid="remove-look" style={COLUMN}>
      <div className="nodrag" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="k-btn k-btn--secondary k-btn--sm" type="button" disabled={busy} onClick={() => setConfirm(true)}>
          <Icon name="trash" size={15} />
          Remove look
        </button>
      </div>
      {error !== null ? (
        <div role="alert">
          <Badge tone="danger">{error}</Badge>
        </div>
      ) : null}
      {confirm ? (
        <Dialog title="Remove look" onClose={() => setConfirm(false)}>
          <RemoveLookDialogView name={name} busy={busy} onCancel={() => setConfirm(false)} onRemove={() => void remove()} />
        </Dialog>
      ) : null}
    </div>
  );
}

let requestedLook = '';
/** DL-83: the look the next Looks tab starts on (the running generations menu names it); read once on mount. */
export function requestLook(lookId: string): void {
  requestedLook = lookId;
}

function LooksTab({ projectId, subjectId }: { projectId: string; subjectId: string }) {
  const kind = useKine((s) => (s.entities['subjects']?.[subjectId] as { kind?: string } | undefined)?.kind ?? '');
  const key = useKine((s) => lookIdsKey(s, subjectId));
  const [picked, setPicked] = useState(requestedLook);
  useEffect(() => {
    requestedLook = '';
  }, []);
  const ids = key === '' ? [] : key.split(',');
  const shown = shownLook(ids, picked);
  // After a removal the shown look is gone; fall back to `default` (DL-80).
  const fallback = () => setPicked(ids.find((id) => isDefaultLook(kineStore.getState().entities['looks']?.[id] as { slug?: string } | undefined)) ?? '');
  return (
    <div style={COLUMN} data-testid="element-looks">
      <LookList projectId={projectId} subjectId={subjectId} kind={kind} selected={picked} onSelect={setPicked} />
      {shown !== '' ? <RemoveLookRow key={shown} projectId={projectId} lookId={shown} onRemoved={fallback} /> : null}
    </div>
  );
}

/** The panel for the open subject; keyed by subject so another card starts on Looks. */
export function ElementPanel({ projectId, subjectId, initialTab = 'looks' }: { projectId: string; subjectId: string; initialTab?: Tab }) {
  const sub = useKine(useShallow((s) => {
    const r = s.entities['subjects']?.[subjectId] as { name?: string; kind?: string } | undefined;
    return { name: r?.name ?? '', kind: r?.kind ?? '' };
  }));
  const [tab, setTab] = useState<Tab>(initialTab);
  const body = useMemo(() => {
    if (tab === 'details') return <DetailsTab projectId={projectId} subjectId={subjectId} />;
    if (tab === 'scenes') return <ScenesTab subjectId={subjectId} />;
    return <LooksTab projectId={projectId} subjectId={subjectId} />;
  }, [tab, projectId, subjectId]);
  return (
    <aside className="k-detail" aria-label="Element details" data-subject-id={subjectId}>
      <div className="k-inspector__head">
        {sub.kind === 'character' ? (
          <span style={{ color: 'var(--text-secondary)' }}>
            <Icon name="user" size={17} />
          </span>
        ) : null}
        <span className="k-inspector__title">{sub.name}</span>
        <button type="button" className="k-iconbtn" aria-label="Close" onClick={() => select(null)}>
          <Icon name="x" size={16} />
        </button>
      </div>
      <div style={{ flex: 1 }}>
        <div className="k-section">
          <div className="k-seg" role="group" aria-label="Element tabs">
            {TABS.map(([id, label]) => (
              <button key={id} type="button" className={tab === id ? 'k-seg__item k-seg__item--on' : 'k-seg__item'} aria-pressed={tab === id} onClick={() => setTab(id)}>
                {label}
              </button>
            ))}
          </div>
          {body}
        </div>
      </div>
    </aside>
  );
}

export function ElementPanelLive() {
  const projectId = useKine((s) => s.ui.projectId);
  const subjectId = useKine((s) => s.ui.elementSubjectId);
  if (projectId === null || subjectId === null) return <aside className="k-detail" aria-label="Element details" />;
  return <ElementPanel key={subjectId} projectId={projectId} subjectId={subjectId} />;
}
