// Properties slot (E1-T02b); E1-T05 fills it.
import { Text } from '../../ui/kit';
import styles from '../EditorScreen.module.css';

export default function PropertiesPanel() {
  return <Text className={styles.quiet}>Select a clip to see its properties</Text>;
}
