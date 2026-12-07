import { expect, it } from 'vitest';
import { CAMERA_MOVES, CAMERA_MOVE_LABELS, CameraLockSchema, cameraLockLabel } from './camera';

it('has the 17 named moves', () => expect(CAMERA_MOVES).toHaveLength(17));
it('accepts static and every move', () => {
  expect(CameraLockSchema.parse({ kind: 'static' })).toEqual({ kind: 'static' });
  for (const move of CAMERA_MOVES) expect(CameraLockSchema.parse({ kind: 'move', move })).toEqual({ kind: 'move', move });
});
it('refuses an unknown move, a move on static, and two moves', () => {
  expect(CameraLockSchema.safeParse({ kind: 'move', move: 'spin' }).success).toBe(false);
  expect(CameraLockSchema.safeParse({ kind: 'static', move: 'pan_left' }).success).toBe(false);
  expect(CameraLockSchema.safeParse({ kind: 'move', move: ['pan_left', 'tilt_up'] }).success).toBe(false);
  expect(CameraLockSchema.safeParse({ kind: 'move', move: 'pan_left', extra: 'tilt_up' }).success).toBe(false);
});
it('labels every id', () => {
  expect(cameraLockLabel({ kind: 'static' })).toBe('Static camera');
  expect(cameraLockLabel({ kind: 'move', move: 'dolly_in' })).toBe('Dolly in');
  for (const move of CAMERA_MOVES) {
    expect(CAMERA_MOVE_LABELS[move]).toBeTruthy();
    expect(cameraLockLabel({ kind: 'move', move })).toBe(CAMERA_MOVE_LABELS[move]);
  }
});
