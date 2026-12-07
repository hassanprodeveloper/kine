// Video-type profiles (V3-T08, DL-111): one data file per type under ./profiles, validated on load.
// Director rules read these, never a hard-coded style (FW/CONVENTIONS).
import { DirectorProfileSchema, PROFILE_SETTING_KEYS, VIDEO_TYPES, type DirectorProfile, type VideoType } from '@kine/schema';

type ProfileFile = { default: unknown };

/** Parses every file; a broken one throws naming it. Exported for the tests. */
export function buildProfiles(files: Record<string, ProfileFile>): Map<string, DirectorProfile> {
  const out = new Map<string, DirectorProfile>();
  for (const [path, mod] of Object.entries(files)) {
    const r = DirectorProfileSchema.safeParse(mod.default);
    if (!r.success) throw new Error(`Director profile ${path} is invalid: ${r.error.message}`);
    out.set(r.data.id, r.data);
  }
  return out;
}

let cache: Map<string, DirectorProfile> | undefined;

export function loadProfiles(): Map<string, DirectorProfile> {
  cache ??= buildProfiles(import.meta.glob<ProfileFile>('./profiles/*.json', { eager: true }));
  return cache;
}

export function profileFor(id: VideoType | string): DirectorProfile {
  const p = loadProfiles().get(id);
  if (p === undefined) throw new Error(`No director profile for video type: ${id}`);
  return p;
}

export const isProfileSettingKey = (k: string): boolean => (PROFILE_SETTING_KEYS as readonly string[]).includes(k);

/** The profile with the project's overrides applied; keys that are not profile settings are ignored. */
export function effectiveProfile(id: VideoType | string, overrides: Record<string, unknown> = {}): DirectorProfile {
  const base = profileFor(id);
  const applied = Object.fromEntries(Object.entries(overrides).filter(([k]) => isProfileSettingKey(k)));
  return DirectorProfileSchema.parse({ ...base, ...applied });
}

export { VIDEO_TYPES };
