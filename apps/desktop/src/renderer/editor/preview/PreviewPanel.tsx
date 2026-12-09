// Preview slot (E1-T02b); E1-T04 fills it.
import { Text } from '../../ui/kit';
import { useEditor } from '../store/context';
import { clipCount } from '../store/selectors';
import styles from '../EditorScreen.module.css';

export default function PreviewPanel() {
  const n = useEditor((s) => clipCount(s.project));
  return n === 0 ? <Text className={styles.quiet}>Nothing to play yet</Text> : null;
}
