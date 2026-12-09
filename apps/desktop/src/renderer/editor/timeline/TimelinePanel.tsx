// Timeline slot (E1-T02b); E1-T03 fills it.
import { Text } from '../../ui/kit';
import { useEditor } from '../store/context';
import { clipCount } from '../store/selectors';
import styles from '../EditorScreen.module.css';

export default function TimelinePanel() {
  const n = useEditor((s) => clipCount(s.project));
  return <Text className={styles.quiet}>{n === 0 ? "The timeline fills with the film's clips" : `${n} ${n === 1 ? 'clip' : 'clips'}`}</Text>;
}
