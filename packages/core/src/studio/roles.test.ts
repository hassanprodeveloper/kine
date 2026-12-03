import { describe, expect, it } from 'vitest';
import { assignRole, canAttach, validateRefs, type RoleManifest, type StudioRef } from './roles';

const video: RoleManifest = { modality: 'video', capabilities: { refs: { images: 2, videos: 1, audios: 0 }, frames: { first: true, last: false } } };
const img: RoleManifest = { modality: 'image', capabilities: { refs: { images: 3, videos: 0, audios: 0 }, frames: { first: false, last: false } } };
const ref = (assetId: string, kind: StudioRef['kind'] = 'image', role: StudioRef['role'] = 'reference'): StudioRef => ({ assetId, kind, role });

describe('validateRefs', () => {
  it('limits per type', () => {
    expect(validateRefs(video, [ref('a'), ref('b')])).toEqual([]);
    expect(validateRefs(video, [ref('a'), ref('b'), ref('c')])[0]?.code).toBe('limit');
    expect(validateRefs(video, [ref('v1', 'video'), ref('v2', 'video')])[0]?.code).toBe('limit');
    expect(validateRefs(video, [ref('s', 'audio')])[0]?.message).toMatch(/no audio/);
  });
  it('first frame only where supported, once, on an image', () => {
    expect(validateRefs(video, [ref('a', 'image', 'first_frame')])).toEqual([]);
    expect(validateRefs(video, [ref('a', 'image', 'last_frame')])[0]?.code).toBe('role_unsupported');
    expect(validateRefs(video, [ref('a', 'image', 'first_frame'), ref('b', 'image', 'first_frame')]).some((i) => i.code === 'role_unsupported')).toBe(true);
    expect(validateRefs(video, [ref('v', 'video', 'first_frame')])[0]?.code).toBe('role_needs_image');
  });
  it('Image mode refuses frame roles', () => {
    expect(validateRefs(img, [ref('a', 'image', 'first_frame')])[0]?.message).toMatch(/Image mode/);
    expect(validateRefs(img, [ref('a', 'image', 'last_frame')])[0]?.code).toBe('role_unsupported');
    expect(validateRefs(img, [ref('a'), ref('b')])).toEqual([]);
  });
});

describe('assignRole', () => {
  it('choosing a frame role again moves it', () => {
    const out = assignRole([ref('a', 'image', 'first_frame'), ref('b')], 'b', 'first_frame');
    expect(out.map((r) => r.role)).toEqual(['reference', 'first_frame']);
  });
  it('reference does not displace anything', () => {
    const out = assignRole([ref('a', 'image', 'first_frame'), ref('b')], 'b', 'reference');
    expect(out.map((r) => r.role)).toEqual(['first_frame', 'reference']);
  });
});

describe('canAttach', () => {
  it('refuses at the limit and when the type is unsupported', () => {
    expect(canAttach(video, [ref('a')], 'image')).toBeUndefined();
    expect(canAttach(video, [ref('a'), ref('b')], 'image')?.code).toBe('limit');
    expect(canAttach(img, [], 'video')?.message).toMatch(/no video/);
  });
});
