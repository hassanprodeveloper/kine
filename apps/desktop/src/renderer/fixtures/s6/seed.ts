// S6 live seeds (`?fixture=<name>&source=live`): what each Setup, Providers and Skills reference draws, as the results the stub answers with.
// Values are the references' placeholders (S6 rule 6, `providers-and-skills.md` Unspecified); real values come only from the engine.
import type { AppSnapshot, BackendStatus } from '@kine/schema';

/** `provider.list` row as the Providers page draws it (S6-T04 owns the real schema; this is the seed's local shape). */
export interface SeedProviderRow {
  provider: string;
  summary: string;
  status: 'valid' | 'rejected' | 'none' | 'paused';
  last4: string | null;
  testedAt: number | null;
  models: { name: string; kind: 'video' | 'image'; on: boolean }[];
}

/** `skill.list` row as `skills-list-editor.html` draws it (spec 11 owns the real schema). */
export interface SeedSkillRow {
  name: string;
  description: string;
  usedFor: 'prompt_rewrite' | 'sheet_prompts';
  origin: 'built_in' | 'yours';
}

export type SetupStepName = 'welcome' | 'cli' | 'providers' | 'storage' | 'done';

export interface S6Seed {
  /** The `app.snapshot` answer (settings, key status, Claude Code status). */
  app: AppSnapshot;
  /** The `provider.list` answer. */
  providers: SeedProviderRow[];
  /** The `skill.list` answer. */
  skills: SeedSkillRow[];
  /** The `llm.detect` command result. */
  llmDetect: BackendStatus;
  /** The `storage.freeSpace` answer. */
  freeSpace: { freeBytes: number };
  /** The setup step the screen opens at (S6LiveFixture); absent for the Providers and Skills pages. */
  setupStep?: SetupStepName;
  /** Key drafts the setup opens with (the reference's typed-in fields). */
  initialValues?: Record<string, string>;
}

const T = 1_700_000_000_000;
const GB = 1024 ** 3;
export const SEED_PROJECTS_ROOT = '/Users/hassan/Kine';
export const SEED_CLAUDE_PATH = '/usr/local/bin/claude';

const settings = (completed: boolean): AppSnapshot['settings'] => ({
  'llm.default': 'claude-cli',
  'llm.claude-cli': { path: '', model: '', effort: '', inheritUserConfig: false, configDir: '' },
  'llm.status': null,
  projectsRoot: completed ? SEED_PROJECTS_ROOT : null,
  defaults: { imageModel: null, videoModel: null, aspect: null, resolution: null, duration: null, draft: false },
  'onboarding.completedAt': completed ? T : null,
  'dev.flags': {},
  'tracker.latencyEwma': {},
  'provider.byteplus.assetProjectName': 'default',
  'provider.byteplus.assetTier': 'entry',
});

type KeyRow = AppSnapshot['providers'][number];
const app = (completed: boolean, keys: KeyRow[], signedIn: boolean): AppSnapshot => ({
  settings: settings(completed),
  providers: keys,
  llm: { backend: 'claude-cli', installed: true, version: '2.1.0', compatibility: 'ok', auth: signedIn ? 'signed_in' : 'signed_out' },
  connectivity: null,
  lastSeq: 0,
});

const detect = (signedIn: boolean): BackendStatus => ({
  backend: 'claude-cli',
  status: 'installed',
  version: '2.1.0',
  path: SEED_CLAUDE_PATH,
  source: 'login-shell',
  missingFlags: [],
  elapsedMs: 0,
  overrideIgnored: false,
  auth: signedIn ? 'signed_in' : 'signed_out',
});

const BYTEPLUS_KEY: KeyRow = { provider: 'byteplus', kind: 'api_key', last4: 'a91f', status: 'valid', testedAt: T };
const REJECTED_KEY: KeyRow = { provider: 'minimax', kind: 'api_key', last4: 'ab12', status: 'invalid', testedAt: T };

const BYTEPLUS_ROW: SeedProviderRow = {
  provider: 'byteplus',
  summary: 'Seedance 2.5, Seedream 4.0',
  status: 'valid',
  last4: 'a91f',
  testedAt: T,
  models: [
    { name: 'Seedance 2.5', kind: 'video', on: true },
    { name: 'Seedream 4.0', kind: 'image', on: true },
  ],
};
const LIST_ROWS: SeedProviderRow[] = [
  BYTEPLUS_ROW,
  { provider: 'kling', summary: 'Out of credits. 3 jobs are waiting.', status: 'paused', last4: null, testedAt: null, models: [] },
  { provider: 'minimax', summary: 'Key rejected by MiniMax. Paste it again.', status: 'rejected', last4: null, testedAt: null, models: [] },
  { provider: 'higgsfield', summary: 'No key', status: 'none', last4: null, testedAt: null, models: [] },
];
const SETUP_ROWS: SeedProviderRow[] = [
  BYTEPLUS_ROW,
  { provider: 'kling', summary: 'Kling video', status: 'none', last4: null, testedAt: null, models: [] },
  { provider: 'minimax', summary: 'Hailuo video', status: 'rejected', last4: null, testedAt: null, models: [] },
];

const SKILLS: SeedSkillRow[] = [
  { name: 'Cinematic shot prompts', description: 'Turns a shot idea into camera, light and lens language.', usedFor: 'prompt_rewrite', origin: 'built_in' },
  { name: 'Seedance prompt style', description: 'One paragraph, one beat per shot.', usedFor: 'prompt_rewrite', origin: 'yours' },
  { name: 'Character sheet layout', description: 'Front without head, back with head, and face in one image.', usedFor: 'sheet_prompts', origin: 'built_in' },
  { name: 'Prop sheet angles', description: 'One image of the prop from several angles.', usedFor: 'sheet_prompts', origin: 'built_in' },
  { name: 'Dialogue-free scenes', description: 'Keeps shots silent and describes action only.', usedFor: 'prompt_rewrite', origin: 'yours' },
];

const FREE = { freeBytes: 412 * GB };
const setup = (step: SetupStepName, signedIn: boolean): S6Seed => ({
  app: app(false, [BYTEPLUS_KEY, REJECTED_KEY], signedIn),
  providers: SETUP_ROWS,
  skills: [],
  llmDetect: detect(signedIn),
  freeSpace: FREE,
  setupStep: step,
});
const page = (providers: SeedProviderRow[], skills: SeedSkillRow[], keys: KeyRow[]): S6Seed => ({
  app: app(true, keys, true),
  providers,
  skills,
  llmDetect: detect(true),
  freeSpace: FREE,
});

/** Seeds by fixture name; the names are the reference file names. */
export const S6_SEEDS: Record<string, S6Seed> = {
  'setup-a1-welcome': setup('welcome', false),
  'setup-a2-claude-code': setup('cli', false),
  'setup-a3-providers': setup('providers', true),
  'setup-a4-storage': setup('storage', true),
  'setup-a5-ready': setup('done', true),
  'providers-list': page(LIST_ROWS, [], [BYTEPLUS_KEY]),
  'providers-empty': page([], [], []),
  'providers-add-dialog': page([], [], []),
  'skills-list-editor': page([], SKILLS, [BYTEPLUS_KEY]),
};

/** The names `?fixture=` can use for S6 live runs (what an unknown name lists). */
export function s6FixtureNames(): string[] {
  return Object.keys(S6_SEEDS).sort();
}
