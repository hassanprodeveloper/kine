// Properties panel (E1-T05): the selected clip, read-only. No inputs in E1; editing comes in E3.
import { formatTimecode, type EditorElement } from '@kine/schema';
import { Heading, Separator, Text } from '../../ui/kit';
import { elementById, sceneOf } from '../store/selectors';
import { useEditor } from '../store/context';
import { usePlaceholderStatus } from '../timeline/Placeholder';
import AudioProperties from './properties/AudioProperties';
import GraphicProperties from './properties/GraphicProperties';
import TextProperties from './properties/TextProperties';
import EffectsProperties, { EffectLayerProperties, FilmProperties, hasEffects } from './properties/EffectsProperties';
import MaskProperties, { hasMask } from './properties/MaskProperties';
import TransformProperties, { hasTransform } from './properties/TransformProperties';
import styles from './panels.module.css';

/** `SH02 · T03` from a name like `S001_SH02_T03`; a dash when the name carries no numbers. */
export function shotTake(name: string): string {
  const m = /SH(\d+)\D+T(\d+)/i.exec(name);
  return m === null ? '—' : `SH${m[1]} · T${m[2]}`;
}

export default function PropertiesPanel() {
  const project = useEditor((s) => s.project);
  const fps = useEditor((s) => s.fps);
  const selectedId = useEditor((s) => s.selectedId);
  const el: EditorElement | undefined = selectedId === null ? undefined : elementById(project, selectedId);
  const status = usePlaceholderStatus(el?.type === 'placeholder' ? el.shotId : null);
  if (el === undefined) {
    return (
      <div className={styles.props}>
        <Text className={styles.quiet}>Select a clip to see its properties</Text>
        <Separator className={styles.sep} />
        <FilmProperties />
      </div>
    );
  }
  if (el.type === 'effect') return <EffectLayerProperties key={el.id} element={el} />;

  // The Transform group sits above the type-specific fields (E6-T04).
  if (el.type === 'text' || el.type === 'graphic') {
    return (
      <div className={styles.props}>
        <TransformProperties key={`t-${el.id}`} element={el} />
        <Separator className={styles.sep} />
        <EffectsProperties key={`e-${el.id}`} element={el} />
        <Separator className={styles.sep} />
        {hasMask(el) ? (
          <>
            <MaskProperties key={`m-${el.id}`} element={el} />
            <Separator className={styles.sep} />
          </>
        ) : null}
        {el.type === 'text' ? <TextProperties key={el.id} element={el} /> : <GraphicProperties key={el.id} element={el} />}
      </div>
    );
  }

  if (el.type === 'audio') {
    return (
      <div className={styles.props}>
        <Heading level={3} className={styles.clipName}>{el.name}</Heading>
        <dl className={styles.dl}>
          {[['Start', formatTimecode(el.startTime, fps)], ['Duration', formatTimecode(el.duration, fps)], ['End', formatTimecode(el.startTime + el.duration, fps)]].map(([label, value]) => (
            <div key={label} className={styles.pair}>
              <dt><Text className={styles.label}>{label}</Text></dt>
              <dd><Text className={styles.value}>{value}</Text></dd>
            </div>
          ))}
        </dl>
        <Separator className={styles.sep} />
        <AudioProperties key={el.id} element={el} />
      </div>
    );
  }

  const scene = sceneOf(project, el.id);
  const sceneLabel = project.markers.find((m) => m.sceneId === scene && scene !== null)?.label ?? '—';
  const tc = (t: number) => formatTimecode(t, fps);
  const rows: [string, string][] = el.type === 'placeholder' ? [
    ['Scene', sceneLabel],
    ['Start', tc(el.startTime)],
    ['Duration', tc(el.duration)],
    ['End', tc(el.startTime + el.duration)],
    ['Origin', 'Auto-assembled'],
    ['Status', status ?? 'No ready take'],
  ] : el.type === 'image' || el.type === 'sticker' ? [
    ['Start', tc(el.startTime)],
    ['Duration', tc(el.duration)],
    ['End', tc(el.startTime + el.duration)],
    ['Origin', el.origin === 'auto' ? 'Auto-assembled' : 'Edited'],
  ] : [
    ['Scene', sceneLabel],
    ['Shot / Take', shotTake(el.name)],
    ['Start', tc(el.startTime)],
    ['Duration', tc(el.duration)],
    ['End', tc(el.startTime + el.duration)],
    ['Source in', tc(el.trimStart)],
    ['Source out', tc(el.duration + el.trimStart)],
    ['Origin', el.origin === 'auto' ? 'Auto-assembled' : 'Edited'],
    ['Frame rate', `${fps} fps`],
  ];
  return (
    <div className={styles.props}>
      <Heading level={3} className={styles.clipName}>{el.name}</Heading>
      {hasTransform(el) ? (
        <>
          <TransformProperties key={`t-${el.id}`} element={el} />
          <Separator className={styles.sep} />
          {hasEffects(el) ? (
            <>
              <EffectsProperties key={`e-${el.id}`} element={el} />
              <Separator className={styles.sep} />
            </>
          ) : null}
          {hasMask(el) ? (
            <>
              <MaskProperties key={`m-${el.id}`} element={el} />
              <Separator className={styles.sep} />
            </>
          ) : null}
        </>
      ) : null}
      <dl className={styles.dl}>
        {rows.map(([label, value]) => (
          <div key={label} className={styles.pair}>
            <dt><Text className={styles.label}>{label}</Text></dt>
            <dd><Text className={styles.value}>{value}</Text></dd>
          </div>
        ))}
      </dl>
      {el.type === 'video' ? (
        <>
          <Separator className={styles.sep} />
          <AudioProperties key={`a-${el.id}`} element={el} />
        </>
      ) : null}
    </div>
  );
}
