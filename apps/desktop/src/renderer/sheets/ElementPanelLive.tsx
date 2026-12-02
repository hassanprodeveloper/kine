// Element side panel (DL-71, W12, W13, G2, R7): `k-detail` (420 px) of the pressed Elements card, tabs Looks · Details · Scenes.
// Looks = the looks of the subject (sheet image, chips, add-variant menu, generate / upload panels, Lock, identity; the failed
// sheet card's Retry is the card's own `attempt.retry`); Details = the subject fields form (`subject.update`); Scenes = the
// scenes that use the subject, as `k-srow` rows. Instant (M8). Closed by `select(null)`: the close button and Esc.
import { useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { panToNode } from '../canvas/live/focus';
import { getKine } from '../kine';
import { Icon } from '../shell/icons';
import { kineStore, select, useKine, type KineState } from '../store';
import { pressKey } from '../ui/pressKey';
import { LookList } from './LookList';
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

function LooksTab({ projectId, subjectId }: { projectId: string; subjectId: string }) {
  const kind = useKine((s) => (s.entities['subjects']?.[subjectId] as { kind?: string } | undefined)?.kind ?? '');
  const [picked, setPicked] = useState('');
  return (
    <div style={COLUMN} data-testid="element-looks">
      <LookList projectId={projectId} subjectId={subjectId} kind={kind} selected={picked} onSelect={setPicked} />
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
