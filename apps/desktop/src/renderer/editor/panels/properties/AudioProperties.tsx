// Audio properties (E5-T02c, A-E5-3, A-E5-4, A-E6-9): Volume (dB) and Mute for a video or audio clip; a video whose audio was extracted shows Recover audio instead.
import type { EditorElement } from '@kine/schema';
import { Button, Heading, NumberField, Switch, Text } from '../../../ui/kit';
import { recoverAudioCommand, updateAudioCommand } from '../../audio/extract';
import { useEditor } from '../../store/context';
import styles from '../panels.module.css';

// Intl has no decibel unit, so the format is a signed integer (`+0`) and the unit is the field's description (A-E5-T02c-1).
const DB = { signDisplay: 'exceptZero', maximumFractionDigits: 0 } as const;

export default function AudioProperties({ element }: { element: Extract<EditorElement, { type: 'video' | 'audio' }> }) {
  const execute = useEditor((s) => s.execute);
  const volume = element.volume ?? 0;
  const extracted = element.type === 'video' && element.sourceAudio === false;
  return (
    <div role="group" aria-labelledby={`audio-${element.id}`} className={styles.group}>
      <Heading level={4} id={`audio-${element.id}`} className={styles.groupTitle}>Audio</Heading>
      {extracted ? (
        <>
          <Text className={styles.quiet}>Audio extracted to its own track</Text>
          <Button variant="secondary" onPress={() => execute(recoverAudioCommand(element.id))}>Recover audio</Button>
        </>
      ) : (
        <>
          <NumberField
            label="Volume"
            minValue={-60}
            maxValue={20}
            step={1}
            description="dB"
            formatOptions={DB}
            value={volume}
            onChange={(v) => { if (Number.isFinite(v) && v !== volume) execute(updateAudioCommand(element.id, { volume: Math.round(v) }, 'Volume')); }}
          />
          <Switch isSelected={element.muted} onChange={(muted) => execute(updateAudioCommand(element.id, { muted }, 'Mute'))}>Mute</Switch>
        </>
      )}
    </div>
  );
}
