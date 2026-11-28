// Look (sheet) lock rules (04 §7, Q-2-3, Q-2-26). Pure: callers read the rows and apply the verdict.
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

const fail = (code: 'locked' | 'invalid_request', message: string): LockVerdict => ({ ok: false, error: kineError(code, message).kine });
const shots = (n: number): string => `${n} ${n === 1 ? 'shot' : 'shots'}`;

/** Lock needs a selected ready sheet take of this look (04 §7). */
export function canLock(look: LockLook, take: LockTake | undefined): LockVerdict {
  if (look.locked) return fail('locked', 'The look is already locked');
  if (take === undefined || take.deleted || take.cardLookId !== look.id) return fail('invalid_request', 'unknown take for this look');
  if (take.status !== 'ready' || take.outputAssetId === null) return fail('invalid_request', 'Locking needs a ready sheet take');
  return { ok: true };
}

/** Unlock only when no shot references the look (04 §7). */
export function canUnlock(usingShots: number): LockVerdict {
  return usingShots > 0 ? fail('locked', `The look is used by ${shots(usingShots)}; switch them to another look first`) : { ok: true };
}

export interface LookEditPatch {
  name?: boolean;
  description?: boolean;
  /** The sheet itself changes (generate/upload/rerender into this look). */
  sheet?: boolean;
}

export type LookEditPlan = { kind: 'in_place' } | { kind: 'derive' } | { kind: 'reject'; error: KineError };

/**
 * A locked look that shots use is immutable in sheet and description (04 §7): a description edit derives a new
 * unlocked look (Q-2-26); a sheet change is rejected. Everything else (name, crops) edits in place (Q-2-69).
 */
export function planLookEdit(look: { locked: boolean }, usingShots: number, patch: LookEditPatch): LookEditPlan {
  if (!look.locked || usingShots === 0) return { kind: 'in_place' };
  if (patch.sheet === true) {
    return { kind: 'reject', error: kineError('locked', `The look is locked and used by ${shots(usingShots)}`).kine };
  }
  if (patch.description === true) return { kind: 'derive' };
  return { kind: 'in_place' };
}
