// Vendor-neutral skill source contract (spec 18 §6). A source lists skills read-only; nothing here names a vendor.
import type { LlmBackendId } from '../../llm/backend.js';

export interface FoundSkill {
  /** Hex sha256 of the skill folder's real path. */
  id: string;
  realPath: string;
  name: string;
  description: string;
  plugin: string | null;
  /** Hex sha256 of the `SKILL.md` bytes. */
  sha256: string;
  /** `SKILL.md` mtime, ISO. */
  mtime: string;
}

export interface SkippedEntry {
  /** Relative to the source root, never absolute. */
  relPath: string;
  why: 'symlink' | 'denied' | 'invalid' | 'too_deep' | 'too_large';
}

export type SourceScan =
  | { status: 'ok'; skills: FoundSkill[]; skipped: SkippedEntry[] }
  | { status: 'not_available'; reason: 'missing' | 'denied' };

export interface SkillSource {
  id: string;
  owner: LlmBackendId;
  /** The cheap model the owner backend runs `skills.triage` with (spec 18 §6 "Relevance (triage)"). */
  triageModel: string;
  displayName: string;
  scan(): Promise<SourceScan>;
}
