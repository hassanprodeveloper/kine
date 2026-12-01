// Studio reference roles and limits (16 §3 H4/H5). Pure: the manifest's `refs` counts and `frames` flags decide.
// `first_frame` / `last_frame` are each used once and only on a model that supports them; Image mode has none.
import type { ModelManifest } from '@kine/schema';

export const REFERENCE_ROLES = ['first_frame', 'last_frame', 'reference'] as const;
export type ReferenceRole = (typeof REFERENCE_ROLES)[number];
export type ReferenceKind = 'image' | 'video' | 'audio';

export interface StudioRef {
  assetId: string;
  kind: ReferenceKind;
  role: ReferenceRole;
}

export type RoleManifest = Pick<ModelManifest, 'modality'> & {
  capabilities: {
    refs: Pick<ModelManifest['capabilities']['refs'], 'images' | 'videos' | 'audios'>;
    frames: Pick<ModelManifest['capabilities']['frames'], 'first' | 'last'>;
  };
};

export type RoleIssue = { code: 'role_unknown' | 'role_unsupported' | 'role_needs_image' | 'limit'; message: string; assetId?: string };

const LIMIT_KEY = { image: 'images', video: 'videos', audio: 'audios' } as const;

/** Picking a role for an asset: first/last live on one asset only, so choosing it again moves it (H5). */
export function assignRole(refs: readonly StudioRef[], assetId: string, role: ReferenceRole): StudioRef[] {
  return refs.map((r) => {
    if (r.assetId === assetId) return { ...r, role };
    if (role !== 'reference' && r.role === role) return { ...r, role: 'reference' as const };
    return r;
  });
}

/** Issues for a reference set against one model; an empty list means the set can be submitted. */
export function validateRefs(manifest: RoleManifest, refs: readonly StudioRef[]): RoleIssue[] {
  const issues: RoleIssue[] = [];
  const image = manifest.modality === 'image';
  for (const role of ['first_frame', 'last_frame'] as const) {
    const holders = refs.filter((r) => r.role === role);
    const label = role === 'first_frame' ? 'first frame' : 'last frame';
    const supported = !image && (role === 'first_frame' ? manifest.capabilities.frames.first : manifest.capabilities.frames.last);
    for (const r of holders) {
      if (!supported) issues.push({ code: 'role_unsupported', message: image ? `Image mode takes no ${label}.` : `This model does not take a ${label}.`, assetId: r.assetId });
      else if (r.kind !== 'image') issues.push({ code: 'role_needs_image', message: `A ${label} must be an image.`, assetId: r.assetId });
    }
    if (supported && holders.length > 1) issues.push({ code: 'role_unsupported', message: `Only one ${label} is allowed.` });
  }
  for (const r of refs) {
    if (!(REFERENCE_ROLES as readonly string[]).includes(r.role)) issues.push({ code: 'role_unknown', message: `Unknown role ${String(r.role)}.`, assetId: r.assetId });
  }
  // Frames use the frame slots, not the reference counts (A-51); only plain references count against `refs`.
  for (const kind of ['image', 'video', 'audio'] as const) {
    const max = manifest.capabilities.refs[LIMIT_KEY[kind]];
    const n = refs.filter((r) => r.kind === kind && r.role === 'reference').length;
    if (n > max) issues.push({ code: 'limit', message: max === 0 ? `This model takes no ${kind} references.` : `This model takes at most ${max} ${kind} reference${max === 1 ? '' : 's'}.` });
  }
  return issues;
}

/** Whether another file of `kind` may still be attached (the attach counter, H4). */
export function canAttach(manifest: RoleManifest, refs: readonly StudioRef[], kind: ReferenceKind): RoleIssue | undefined {
  const max = manifest.capabilities.refs[LIMIT_KEY[kind]];
  const n = refs.filter((r) => r.kind === kind).length;
  if (n >= max) return { code: 'limit', message: max === 0 ? `This model takes no ${kind} references.` : `This model takes at most ${max} ${kind} reference${max === 1 ? '' : 's'}.` };
  return undefined;
}
