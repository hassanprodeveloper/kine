import type { OptionSpec } from '@kine/schema';

// Home A Studio view model (home-generation.md). Fixture-backed until unit H lands (MIGRATION.md D2).
export type MediaType = 'image' | 'video';

export interface StudioModel {
  id: string;
  name: string;
  provider: string;
  type: MediaType;
  /** Menu sub-line, e.g. "Video · 15 s · 1080p" (home-spec.html model menu). */
  sub: string;
  /** Picker facts from the manifest capabilities (U11-T02): top resolution and duration range, when the model has them. */
  facts?: { resolution?: string; duration?: string };
  /** Frame tags the model accepts (H5). */
  frames: { first: boolean; last: boolean };
  /** Reference limits per kind; a kind without a limit is left out of the counter. */
  limits: Partial<Record<RefKind, number>>;
  /** Option chip labels for the composer bar ("16:9", "10 s"). */
  options: readonly OptionChip[];
  /** Manifest option specs (`catalog.models.optionSpecs`); the chips come from these once live (H2). */
  specs?: readonly OptionSpec[];
}

export interface OptionChip {
  label: string;
  /** Leading icon key, e.g. "mic" for Audio on. */
  icon?: 'mic';
}

export type RefKind = 'image' | 'video' | 'audio';
export type RefTag = 'first' | 'last' | 'ref';

export interface StudioRef {
  id: string;
  kind: RefKind;
  tag: RefTag;
  /** Poster colour or image for image and video tiles; supplied by the caller. */
  poster?: string;
}

export type GenState =
  | 'refining'
  | 'submitting'
  | 'waiting'
  | 'generating'
  | 'downloading'
  | 'ready'
  | 'failed'
  | 'paused'
  | 'unknown';

export interface GenItem {
  id: string;
  state: GenState;
  type: MediaType;
  prompt: string;
  /** "Seedance 2.5 · 10 s" */
  meta: string;
  /** Relative time, "12 min ago". */
  time: string;
  /** Progress bar fill, 0 to 100 (submitting, generating, downloading). */
  progress?: number;
  /** Elapsed time for generating ("0:42"). */
  elapsed?: string;
  /** Poster for ready cards; supplied by the caller. */
  poster?: string;
  /** Muted proxy URL for the hover player on ready video cards (H10). */
  proxySrc?: string;
  /** Duration pill for ready video cards ("10 s"). */
  duration?: string;
  favorite?: boolean;
  /** One-line provider reason for failed cards. */
  reason?: string;
}

export type TypeFilter = 'all' | 'image' | 'video';

export interface HistoryFilter {
  type: TypeFilter;
  favorites: boolean;
}
