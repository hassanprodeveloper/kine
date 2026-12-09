// Media slot (E1-T02b); E1-T05 fills it.
import { Text } from '../../ui/kit';
import styles from '../EditorScreen.module.css';

export default function MediaPanel() {
  return <Text className={styles.quiet}>No media yet</Text>;
}
