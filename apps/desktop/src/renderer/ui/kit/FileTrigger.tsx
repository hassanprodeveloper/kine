'use client';
// The starter has no FileTrigger; this is the React Aria component re-exported so screens import it from the kit (A-U0-T02-2).
import {FileTrigger as AriaFileTrigger, type FileTriggerProps} from 'react-aria-components/FileTrigger';

export function FileTrigger(props: FileTriggerProps) {
  return <AriaFileTrigger {...props} />;
}
