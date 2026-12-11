// Audio properties (E5-T02c, A-E5-3, A-E5-4, A-E6-9): Volume (dB) and Mute for a video or audio clip; a video whose audio was extracted shows Recover audio instead.
// E5-T04a (A-E5-6, A-E5-7): the Speed group, a rate from 0.01 to 5 whose duration change is one command.
// E5-T04c: Keep pitch (enabled when Speed is not 1), one command; the caption says which way the pitch goes.
import { RETIME_MAX, RETIME_MIN, type EditorCredit, type EditorElement } from '@kine/schema';
import { useState } from 'react';
import { getKine } from '../../../kine';
import { Button, Heading, NumberField, Switch, Text } from '../../../ui/kit';
import { recoverAudioCommand, updateAudioCommand } from '../../audio/extract';
import { keepsPitch, rateOf } from '../../audio/retime';
import { setKeepPitchCommand, setRateCommand } from '../../timeline/ops/retime';
import { useEditor, useEditorStore } from '../../store/context';
import styles from '../panels.module.css';

// Intl has no decibel unit, so the format is a signed integer (`+0`) and the unit is the field's description (A-E5-T02c-1).
// The field's grid is 0, 0.05, 0.10 … (React Aria snaps to the step from `minValue`, so 0.05 steps need min 0); a value under 0.01 reads as 0.01 (A-E5-T04a-2).
// The speed format has no `×` either: two decimals, the pitch caption is the description (A-E5-T04a-1).
const RATE = { minimumFractionDigits: 2, maximumFractionDigits: 2 } as const;
const DB = { signDisplay: 'exceptZero', maximumFractionDigits: 0 } as const;

export const creditLine = (c: EditorCredit): string => `"${c.name}" by ${c.author} (${c.url}), ${c.licenseName}`;

/** A Freesound clip's credit (E5-T05b, A-E5-10): what the export credits need, with the link to the sound. */
function CreditGroup({ credit, id }: { credit: EditorCredit; id: string }) {
  const rows: [string, string][] = [['Sound', credit.name], ['Author', credit.author], ['Licence', credit.license === 'cc0' ? 'CC0' : 'CC BY'], ['Credit', creditLine(credit)]];
  return (
    <div role="group" aria-labelledby={`credit-${id}`} className={styles.group}>
      <Heading level={4} id={`credit-${id}`} className={styles.groupTitle}>Freesound</Heading>
      {rows.map(([label, value]) => (
        <div key={label} className={styles.creditRow}>
          <Text className={styles.quiet}>{label}</Text>
          <Text className={styles.creditValue}>{value}</Text>
        </div>
      ))}
      <Button variant="quiet" onPress={() => void getKine().command('shell.openUrl', { url: credit.url }).catch(() => undefined)}>Open on Freesound</Button>
    </div>
  );
}

export default function AudioProperties({ element }: { element: Extract<EditorElement, { type: 'video' | 'audio' }> }) {
  const execute = useEditor((s) => s.execute);
  const store = useEditorStore();
  const [noRoom, setNoRoom] = useState(false);
  const volume = element.volume ?? 0;
  const rate = rateOf(element);
  const kept = keepsPitch(element);
  const extracted = element.type === 'video' && element.sourceAudio === false;
  const speed = (
    <div role="group" aria-labelledby={`speed-${element.id}`} className={styles.group}>
      <Heading level={4} id={`speed-${element.id}`} className={styles.groupTitle}>Speed</Heading>
      <NumberField
        label="Speed"
        minValue={0}
        maxValue={RETIME_MAX}
        step={0.05}
        description={kept ? 'Pitch kept' : 'Pitch follows speed'}
        formatOptions={RATE}
        isInvalid={noRoom}
        errorMessage="Not enough room on the track"
        value={rate}
        onChange={(v) => {
          if (!Number.isFinite(v) || Math.max(RETIME_MIN, v) === rate) return;
          const { project, ripple, fps, execute } = store.getState();
          const cmd = setRateCommand(element.id, Math.max(RETIME_MIN, v), project, ripple, fps);
          if ('error' in cmd) setNoRoom(true);
          else {
            setNoRoom(false);
            execute(cmd);
          }
        }}
      />
      <Switch isDisabled={rate === 1} isSelected={kept} onChange={(on) => execute(setKeepPitchCommand(element.id, on))}>Keep pitch</Switch>
    </div>
  );
  return (
    <>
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
    {speed}
    {element.type === 'audio' && element.credit !== undefined ? <CreditGroup credit={element.credit} id={element.id} /> : null}
    </>
  );
}
