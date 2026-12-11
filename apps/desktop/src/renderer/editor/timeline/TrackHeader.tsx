// Track header (E3-T04, A-E3-13): the name, Mute and Hide toggles and, for overlay and audio tracks, Remove. Kit parts only; icon-only 24 px buttons so the row fits the 112 px labels column.
import type { EditorTrack } from '@kine/schema';
import { EyeOff, VolumeX, X } from 'lucide-react';
import { IconButton, Text, ToggleButton } from '../../ui/kit';
import { ICON } from '../../ui/icon';
import styles from './Timeline.module.css';

export interface TrackHeaderProps {
  track: EditorTrack;
  /** Main cannot be removed. */
  removable: boolean;
  onMute(): void;
  onHide(): void;
  onRemove(): void;
}

export function TrackHeader({ track, removable, onMute, onHide, onRemove }: TrackHeaderProps) {
  const name = removable ? track.name : 'Main';
  const icon = (Icon: typeof EyeOff) => <Icon size={ICON.size} strokeWidth={ICON.strokeWidth} aria-hidden />;
  return (
    <div className={styles.head} data-track-id={track.id}>
      <Text className={styles.trackName}>{name}</Text>
      <div className={styles.headControls}>
        <ToggleButton aria-label={`Mute ${name}`} variant="quiet" data-icon-only="" data-size="sm" isSelected={track.muted} onChange={onMute}>
          {icon(VolumeX)}
        </ToggleButton>
        <ToggleButton aria-label={`Hide ${name}`} variant="quiet" data-icon-only="" data-size="sm" isSelected={track.hidden} onChange={onHide}>
          {icon(EyeOff)}
        </ToggleButton>
        {removable ? <IconButton icon={X} size="sm" aria-label={`Remove ${name}`} title={`Remove ${name}`} onPress={onRemove} /> : null}
      </div>
    </div>
  );
}
