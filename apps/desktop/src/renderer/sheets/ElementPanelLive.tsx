// Element side panel (DL-71, W12, W13, G2, R7): `k-detail` (420 px) of the pressed Elements card, tabs Character sheets / Sheets · Details · Scenes.
// Sheets = one `VariantSection` per look (DL-84) and "+ Add variant"; Details = the subject fields form (`subject.update`); Scenes = the
// scenes that use the subject, as `k-srow` rows. Instant (M8). Closed by `select(null)`: the close button and Esc.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { panToNode } from '../canvas/live/focus';
import { getKine } from '../kine';
import { Icon, ICONS } from '../shell/icons';
import { kineStore, select, useKine, type KineState } from '../store';
import { Badge } from '../ui';
import { Button, GridList, GridListItem, IconButton, Tab, TabList, TabPanel, Tabs } from '../ui/kit';
import { lookIdsKey } from './select';
import { nextVariantName, VariantSection } from './VariantSection';
import css from './VariantSection.module.css';
import { SubjectFieldsForm, type StoredFields, type SubjectPatch } from './SubjectFieldsForm';

export type Tab = 'looks' | 'details' | 'scenes';
/** DL-84 (1): the first tab is "Character sheets" for characters, "Sheets" for locations and props. */
export const sheetsTabLabel = (kind: string): string => (kind === 'character' ? 'Character sheets' : 'Sheets');
export { RemoveLookDialogView } from './VariantSection';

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
      <GridList aria-label="Scenes" layout="stack" selectionMode="none" className={`react-aria-GridList ${css['rows']}`}>
        {uses.map((u) => (
          <GridListItem key={u.id} id={u.id} textValue={u.title} className={`react-aria-GridListItem k-srow ${css['srow']}`} data-scene={u.id} onAction={() => openSceneFromElement(u.id)}>
            <span className="k-srow__no">{u.no}</span>
            <div className="k-srow__main">
              <div className="k-srow__title">{u.title}</div>
            </div>
          </GridListItem>
        ))}
      </GridList>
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

let requestedLook = '';
/** DL-83: the look the next Looks tab starts on (the running generations menu names it); read once on mount. */
export function requestLook(lookId: string): void {
  requestedLook = lookId;
}

/** Names of the subject's locked variants, joined with U+0000 so the selector result is a primitive. */
function lockedNamesKey(s: KineState, subjectId: string): string {
  const out: string[] = [];
  for (const l of Object.values(s.entities['looks'] ?? {}) as { subject_id?: string; locked_at?: number | null; name?: string }[])
    if (l.subject_id === subjectId && typeof l.locked_at === 'number' && typeof l.name === 'string') out.push(l.name);
  return out.join('\u0000');
}

/** Names of the subject's variants in creation order, joined with U+0000. */
function lookNamesKey(s: KineState, ids: readonly string[]): string {
  return ids.map((id) => ((s.entities['looks']?.[id] as { name?: string } | undefined)?.name) ?? '').join('\u0000');
}

/** "+ Add variant" at the end of the list (DL-84 (3)): `look.create` with the next "Variant <n>"; the engine's `look.upserted` adds the section. */
function AddVariant({ projectId, subjectId, names }: { projectId: string; subjectId: string; names: readonly string[] }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const add = (): void => {
    setBusy(true);
    setError(null);
    getKine()
      .command('look.create', { subjectId, name: nextVariantName(names) }, `project:${projectId}`)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setBusy(false));
  };
  return (
    <div className={`nodrag ${css['stack']}`}>
      <div>
        <Button variant="secondary" size="sm" isPending={busy} onPress={add}>
          <Icon name="plus" size={15} />
          <span>Add variant</span>
        </Button>
      </div>
      {error !== null ? (
        <div role="alert">
          <Badge tone="danger">{error}</Badge>
        </div>
      ) : null}
    </div>
  );
}

function LooksTab({ projectId, subjectId }: { projectId: string; subjectId: string }) {
  const kind = useKine((s) => (s.entities['subjects']?.[subjectId] as { kind?: string } | undefined)?.kind ?? '');
  const subjectName = useKine((s) => (s.entities['subjects']?.[subjectId] as { name?: string } | undefined)?.name ?? '');
  const key = useKine((s) => lookIdsKey(s, subjectId));
  const lockedKey = useKine((s) => lockedNamesKey(s, subjectId));
  const ids = useMemo(() => (key === '' ? [] : key.split(',')), [key]);
  const namesKey = useKine((s) => lookNamesKey(s, ids));
  const lockedNames = useMemo(() => (lockedKey === '' ? [] : lockedKey.split('\u0000')), [lockedKey]);
  const names = useMemo(() => namesKey.split('\u0000'), [namesKey]);
  // DL-83: the running generations menu names the variant to bring into view; read once on mount.
  const wanted = useRef(requestedLook);
  useEffect(() => {
    requestedLook = '';
    if (wanted.current !== '') document.querySelector(`[data-look-id="${wanted.current}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }, []);
  return (
    <div className={css['stack']} data-testid="element-looks">
      {ids.length === 0 ? <div className="k-node__line">No variants yet</div> : null}
      {ids.map((id) => (
        <VariantSection key={id} projectId={projectId} subjectId={subjectId} lookId={id} kind={kind} subjectName={subjectName} lockedNames={lockedNames} />
      ))}
      <AddVariant projectId={projectId} subjectId={subjectId} names={names} />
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
  return (
    <aside className="k-detail" aria-label="Element details" data-subject-id={subjectId}>
      <div className="k-inspector__head">
        {sub.kind === 'character' ? (
          <span style={{ color: 'var(--text-secondary)' }}>
            <Icon name="user" size={17} />
          </span>
        ) : null}
        <span className="k-inspector__title" data-panel="title">{sub.name}</span>
        <IconButton aria-label="Close" icon={ICONS.x} onPress={() => select(null)} />
      </div>
      <div style={{ flex: 1 }}>
        <div className="k-section">
          <Tabs selectedKey={tab} onSelectionChange={(k) => setTab(k as Tab)} className={`react-aria-Tabs ${css['tabs']}`}>
            <TabList aria-label="Element tabs" className={`react-aria-TabList ${css['tabList']}`}>
              <Tab id="looks">{sheetsTabLabel(sub.kind)}</Tab>
              <Tab id="details">Details</Tab>
              <Tab id="scenes">Scenes</Tab>
            </TabList>
            <TabPanel id="looks" className={`react-aria-TabPanel ${css['tabPanel']}`}>
              <LooksTab projectId={projectId} subjectId={subjectId} />
            </TabPanel>
            <TabPanel id="details" className={`react-aria-TabPanel ${css['tabPanel']}`}>
              <DetailsTab projectId={projectId} subjectId={subjectId} />
            </TabPanel>
            <TabPanel id="scenes" className={`react-aria-TabPanel ${css['tabPanel']}`}>
              <ScenesTab subjectId={subjectId} />
            </TabPanel>
          </Tabs>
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
