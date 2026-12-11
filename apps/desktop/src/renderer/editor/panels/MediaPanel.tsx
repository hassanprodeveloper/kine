// Media panel (E1-T05, A-E1-9): the timeline's clips under their scene marker, in timeline order. Read-only; one selection with the timeline.
import { useEffect, useState } from 'react';
import { formatTimecode, type EditorElement } from '@kine/schema';
import { useStore } from 'zustand';
import { getKine } from '../../kine';
import { kineStore } from '../../store';
import { Button, FormMessage, GridList, GridListHeader, GridListItem, GridListSection, SearchField, Tab, TabList, TabPanel, Tabs, Text } from '../../ui/kit';
import { addEffect, insertEffectLayer } from '../effects/commands';
import { effectDefinitions } from '../effects/definitions';
import { buildGraphicPreviewUrl, getGraphicDefinition, registerDefaultGraphics, graphicsRegistry } from '../render/graphics';
import { shapesProvider } from '../render/stickers/providers/shapes';
import type { StickerItem } from '../render/stickers/types';
import { posterUrl } from '../media/url';
import { allElements, elementById, sceneOf } from '../store/selectors';
import { useEditor, useEditorStore } from '../store/context';
import { graphicElement, imageElement, imageName, insertElementCommand, stickerElement } from '../overlays/elements';
import { insertAudioCommand } from '../audio/insert';
import { insertOverlayCommand, textElement } from '../overlays/insert';
import Captions from './Captions';
import SoundLibrary from './SoundLibrary';
import styles from './panels.module.css';

function MediaList() {
  const project = useEditor((s) => s.project);
  const fps = useEditor((s) => s.fps);
  const selectedId = useEditor((s) => s.selectedId);
  const select = useEditor((s) => s.select);
  const seek = useEditor((s) => s.seek);
  const projectId = useStore(kineStore, (s) => s.ui.projectId) ?? '';

  const clips = allElements(project)
    .filter((e) => e.type === 'video' || e.type === 'image')
    .sort((a, b) => a.startTime - b.startTime);
  if (clips.length === 0) return <Text className={styles.quiet}>No media yet</Text>;

  const labelOf = (sceneId: string | null) => project.markers.find((m) => m.sceneId === sceneId && sceneId !== null)?.label ?? 'Clips';
  const groups: { key: string; label: string; items: EditorElement[] }[] = [];
  for (const c of clips) {
    const scene = sceneOf(project, c.id);
    const key = scene ?? '';
    let g = groups.find((x) => x.key === key);
    if (g === undefined) {
      g = { key, label: labelOf(scene), items: [] };
      groups.push(g);
    }
    g.items.push(c);
  }

  return (
    <GridList
      aria-label="Film clips"
      layout="stack"
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={selectedId === null ? [] : [selectedId]}
      onSelectionChange={(keys) => {
        const id = [...keys][0];
        if (id === undefined) return;
        const el = clips.find((c) => c.id === id);
        select(String(id));
        if (el !== undefined) seek(el.startTime);
      }}
      className={`react-aria-GridList ${styles.list}`}
    >
      {groups.map((g) => (
        <GridListSection key={g.key} className={`react-aria-GridListSection ${styles.section}`}>
          <GridListHeader className={`react-aria-GridListHeader ${styles.header}`}>{g.label}</GridListHeader>
          {g.items.map((c) => {
            const time = formatTimecode(c.duration, fps);
            return (
              <GridListItem key={c.id} id={c.id} textValue={`${c.name}, ${time}`} aria-label={`${c.name}, ${time}`} className={`react-aria-GridListItem ${styles.row}`}>
                {'assetId' in c ? <img alt="" src={posterUrl(projectId, c.assetId)} className={styles.thumb} draggable={false} /> : null}
                <span className={styles.text}>
                  <Text className={styles.name}>{c.name}</Text>
                  <Text className={styles.duration}>{time}</Text>
                </span>
              </GridListItem>
            );
          })}
        </GridListSection>
      ))}
    </GridList>
  );
}

/** The Media tab's "Add image…" (A-E6-8) and "Import audio…" (A-E5-8): the engine copies the picked file; the panel then inserts the element at the playhead as one undoable command. */
function ImportButtons() {
  const ready = useEditor((s) => s.status === 'ready');
  const execute = useEditor((s) => s.execute);
  const editorStore = useEditorStore();
  const projectId = useStore(kineStore, (s) => s.ui.projectId) ?? '';
  const [error, setError] = useState<string | null>(null);
  const run = (kind: 'image' | 'audio') => {
    setError(null);
    getKine()
      .command('media.import', { kind, role: 'reference', target: { editor: true } }, `project:${projectId}`)
      .then((r) => {
        if (r.assetId === null) return;
        if (kind === 'audio') {
          if (r.durationMs === undefined || r.name === undefined) throw new Error('The file could not be decoded');
          execute(insertAudioCommand({ assetId: r.assetId, name: r.name, durationMs: r.durationMs }));
          return;
        }
        const { project } = editorStore.getState();
        execute(insertElementCommand(imageElement(r.assetId, imageName(project))));
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  };
  return (
    <>
      <Button variant="secondary" isDisabled={!ready} onPress={() => run('image')}>Add image…</Button>
      <Button variant="secondary" isDisabled={!ready} onPress={() => run('audio')}>Import audio…</Button>
      {error === null ? null : <FormMessage>{error}</FormMessage>}
    </>
  );
}

/** The browse grid shared by Stickers and Graphics: Enter or double-click inserts the item. */
function PreviewGrid({ label, items, onInsert }: { label: string; items: { id: string; name: string; previewUrl: string }[]; onInsert: (id: string) => void }) {
  return (
    <GridList
      aria-label={label}
      layout="grid"
      selectionMode="single"
      selectionBehavior="replace"
      onAction={(key) => onInsert(String(key))}
      renderEmptyState={() => <Text className={styles.quiet}>No matches</Text>}
      className={`react-aria-GridList ${styles.grid}`}
    >
      {items.map((it) => (
        <GridListItem key={it.id} id={it.id} textValue={it.name} aria-label={it.name} className={`react-aria-GridListItem ${styles.cell}`}>
          <img alt="" src={it.previewUrl} className={styles.preview} draggable={false} />
          <Text className={styles.cellName}>{it.name}</Text>
        </GridListItem>
      ))}
    </GridList>
  );
}

function StickersTab() {
  const execute = useEditor((s) => s.execute);
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<StickerItem[]>([]);
  useEffect(() => {
    let live = true;
    void shapesProvider.search({ query }).then((r) => live && setItems(r.items));
    return () => {
      live = false;
    };
  }, [query]);
  return (
    <>
      <SearchField aria-label="Search stickers" placeholder="Search stickers" value={query} onChange={setQuery} />
      <PreviewGrid label="Stickers" items={items} onInsert={(id) => { const it = items.find((i) => i.id === id); if (it) execute(insertElementCommand(stickerElement(it.id, it.name))); }} />
    </>
  );
}

function GraphicsTab() {
  const execute = useEditor((s) => s.execute);
  registerDefaultGraphics();
  const items = graphicsRegistry.getAll().map((d) => ({ id: d.id, name: getGraphicDefinition(d.id).name, previewUrl: buildGraphicPreviewUrl(d.id) }));
  return <PreviewGrid label="Graphics" items={items} onInsert={(id) => execute(insertElementCommand(graphicElement(id)))} />;
}

/** The Effects tab (E7-T02c): one row per effect with "Add <Name> to clip" (needs a visual element selected) and "Add <Name> layer". */
function EffectsTab() {
  const ready = useEditor((s) => s.status === 'ready');
  const execute = useEditor((s) => s.execute);
  const selected = useEditor((s) => (s.selectedId === null ? undefined : elementById(s.project, s.selectedId)));
  const visual = selected !== undefined && ['video', 'image', 'text', 'sticker', 'graphic'].includes(selected.type);
  return (
    <GridList aria-label="Effects" layout="stack" selectionMode="none" className={`react-aria-GridList ${styles.list}`}>
      {Object.values(effectDefinitions).map((d) => (
        <GridListItem key={d.type} id={d.type} textValue={d.name} className={`react-aria-GridListItem ${styles.effectItem}`}>
          <Text className={styles.name}>{d.name}</Text>
          <Button variant="secondary" isDisabled={!ready || !visual} onPress={() => selected !== undefined && execute(addEffect(selected.id, d.type))}>{`Add ${d.name} to clip`}</Button>
          <Button variant="secondary" isDisabled={!ready} onPress={() => execute(insertEffectLayer(d.type))}>{`Add ${d.name} layer`}</Button>
        </GridListItem>
      ))}
    </GridList>
  );
}

/** The Media panel (E6-T02, E6-T03): the clip list with "Add image…", a Text tab, and the Stickers and Graphics grids; every insert is one undoable command at the playhead (A-E6-7). */
export default function MediaPanel() {
  const ready = useEditor((s) => s.status === 'ready');
  const execute = useEditor((s) => s.execute);
  return (
    <Tabs className={styles.tabs}>
      <TabList aria-label="Media panel" className={`react-aria-TabList ${styles.tabList}`}>
        <Tab id="media" className={`react-aria-Tab ${styles.tab}`}>Media</Tab>
        <Tab id="text" className={`react-aria-Tab ${styles.tab}`}>Text</Tab>
        <Tab id="stickers" className={`react-aria-Tab ${styles.tab}`}>Stickers</Tab>
        <Tab id="graphics" className={`react-aria-Tab ${styles.tab}`}>Graphics</Tab>
        <Tab id="effects" className={`react-aria-Tab ${styles.tab}`}>Effects</Tab>
        <Tab id="captions" className={`react-aria-Tab ${styles.tab}`}>Captions</Tab>
        <Tab id="sounds" className={`react-aria-Tab ${styles.tab}`}>Sounds</Tab>
      </TabList>
      <TabPanel id="media" className={styles.tabPanel}>
        <ImportButtons />
        <MediaList />
      </TabPanel>
      <TabPanel id="text" className={styles.tabPanel}>
        <Button variant="secondary" isDisabled={!ready} onPress={() => execute(insertOverlayCommand(textElement()))}>Add text</Button>
      </TabPanel>
      <TabPanel id="stickers" className={styles.tabPanel}>
        <StickersTab />
      </TabPanel>
      <TabPanel id="graphics" className={styles.tabPanel}>
        <GraphicsTab />
      </TabPanel>
      <TabPanel id="effects" className={styles.tabPanel}>
        <EffectsTab />
      </TabPanel>
      <TabPanel id="captions" className={`${styles.tabPanel} ${styles.scroll}`}>
        <Captions />
      </TabPanel>
      <TabPanel id="sounds" className={styles.tabPanel}>
        <SoundLibrary />
      </TabPanel>
    </Tabs>
  );
}
