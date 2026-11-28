// Look (sheet) lock rules (04 §7, W14). Pure: callers read the rows and apply the verdict.
import type { KineError } from '@kine/schema';
import { kineError } from '../errors';

export type LockVerdict = { ok: true } | { ok: false; error: KineError };

export interface LockLook {
  id: string;
  locked: boolean;
}

export interface LockTake {
  status: string;
  outputAssetId: string | null;
  /** The `look_id` of the take's card (a sheet card), null for other cards. */
  cardLookId: string | null;
  deleted: boolean;
}

/** What uses a look: `shot_look` rows and approved scenes that froze it in `scene_subject.look_id`. */
export interface LookUse {
  shots: number;
  scenes: number;
}

const fail = (code: 'locked' | 'invalid_request', message: string): LockVerdict => ({ ok: false, error: kineError(code, message).kine });

/** "2 shots", "1 approved scene", "1 shot and 2 approved scenes". */
export function lockedUseMessage(use: LookUse): string {
  const parts: string[] = [];
  if (use.shots > 0) parts.push(`${use.shots} ${use.shots === 1 ? 'shot' : 'shots'}`);
  if (use.scenes > 0) parts.push(`${use.scenes} approved ${use.scenes === 1 ? 'scene' : 'scenes'}`);
  return parts.join(' and ');
}

/** Lock needs a ready sheet take of this look (04 §7). */
export function canLock(look: LockLook, take: LockTake | undefined): LockVerdict {
  if (look.locked) return fail('locked', 'The look is already locked');
  if (take === undefined || take.deleted || take.cardLookId !== look.id) return fail('invalid_request', 'unknown take for this look');
  if (take.status !== 'ready' || take.outputAssetId === null) return fail('invalid_request', 'Locking needs a ready sheet take');
  return { ok: true };
}

/** Unlock only when no shot and no approved scene uses the look (04 §7, W14). */
export function canUnlock(use: LookUse): LockVerdict {
  if (use.shots === 0 && use.scenes === 0) return { ok: true };
  const next = use.scenes > 0 ? 'Approved scenes keep their look, so add a new variant to change the sheet.' : 'Switch the shots to another look first.';
  return fail('locked', `The look is used by ${lockedUseMessage(use)}. ${next}`);
}

/** Message for `sheet.generate`/`sheet.upload` on a locked look: unlock only helps while nothing uses it. */
export function lockedSheetMessage(use: LookUse): string {
  if (use.shots === 0 && use.scenes === 0) return 'Unlock or edit the look to create a new one.';
  return `The look is locked and used by ${lockedUseMessage(use)}. Add a new variant to change the sheet.`;
}
