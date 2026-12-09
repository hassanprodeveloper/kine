// Media panel (E1-T05, A-E1-9): the timeline's clips under their scene marker, in timeline order. Read-only; one selection with the timeline.
import { formatTimecode, type EditorElement } from '@kine/schema';
import { useStore } from 'zustand';
import { kineStore } from '../../store';
import { GridList, GridListHeader, GridListItem, GridListSection, Text } from '../../ui/kit';
import { posterUrl } from '../media/url';
import { allElements, sceneOf } from '../store/selectors';
import { useEditor } from '../store/context';
import styles from './panels.module.css';

export default function MediaPanel() {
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
