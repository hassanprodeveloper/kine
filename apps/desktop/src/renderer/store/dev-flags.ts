import { useKine } from './index';
import type { KineState } from './types';

/**
 * Unfinished-UI flags (PLAN Rules "Unfinished UI", Q-1-121, Q-2-58, parent stub): reads `settings['dev.flags'][name]`
 * from the app snapshot. E2E turns a flag on with `settings.update {"dev.flags": {<name>: true}}`; no env var.
 */
export const CHARACTERS_FLAG = 'characters';

export function devFlagOn(state: Pick<KineState, 'app'>, name: string): boolean {
  return state.app.settings?.['dev.flags']?.[name] === true;
}

export function useDevFlag(name: string): boolean {
  return useKine((s) => devFlagOn(s, name));
}
