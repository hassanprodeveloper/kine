// S6 live seeds (`?fixture=<name>&source=live`): what each Setup, Providers and Skills reference draws, as the results the stub answers with.
// Values are the references' placeholders (S6 rule 6, `providers-and-skills.md` Unspecified); real values come only from the engine.
import type { AppSnapshot, BackendStatus, LlmUsageLimits } from '@kine/schema';
import { STATUS_BAR_USAGE } from '../live/seed';

/**
 * `provider.list` row, mirroring S6-T04's `ProviderListRowSchema` (commit fccde36, `packages/schema/src/queries/provider.ts`) field for field.
 * The query's result is `{ providers: SeedProviderRow[] }`. seed.test switches to the schema once S6-T04 merges (S6-T04, PLAN :1227).
 */
export interface SeedProviderRow {
  id: string;
  name: string;
  modelSummary: string;
  state: 'connected' | 'paused' | 'rejected' | 'not_connected';
  reason: 'quota_exhausted' | 'auth_invalid' | null;
  last4: string | null;
  testedAt: number | null;
  waitingJobs: number;
  running: number;
  spend: number | null;
}

/** One `skill.list` row (the S6-T07 schema, 11 §4). Only the reference's drawn text is seeded; the rest is empty. */
export interface SeedSkillRow {
  name: string;
  description: string;
  instructions: string;
  builtIn: boolean;
  enabled: boolean;
  addedAt: string;
}

/** One `skill.sources` row (03 §4). */
export interface SeedClaudeSkill {
  id: string;
  name: string;
  description: string;
  plugin: string | null;
  relevance: 'pending' | 'relevant' | 'hidden';
  reason: string | null;
  override: 'show' | 'hide' | null;
  added: boolean;
  updateAvailable: boolean;
}

export type SetupStepName = 'welcome' | 'cli' | 'providers' | 'done';

export interface S6Seed {
  /** The Claude Code usage reading the status bar shows (DL-81); loaded into `app.usage` by the fixture, as the live fixture does. */
  usage?: LlmUsageLimits;
  /** The `app.snapshot` answer (settings, key status, Claude Code status). */
  app: AppSnapshot;
  /** The `provider.list` answer. */
  providers: SeedProviderRow[];
  /** The `skill.list` answer. */
  skills: SeedSkillRow[];
  /** The `llm.detect` command result. */
  llmDetect: BackendStatus;
  /** The `storage.freeSpace` answer. */
  freeSpace: { path: string; freeBytes: number; totalBytes: number; writable: boolean };
  /** The `catalog.models` answer's models (the Providers detail lists a provider's models, PV2); absent = none. */
  models?: { id: string; provider: string; displayName: string; modality: 'image' | 'video' }[];
  /** The `tracker.activity` answer's running count (the status bar's "<n> generations running"); absent = 0. */
  running?: number;
  /** The setup step the screen opens at (S6LiveFixture); absent for the Providers and Skills pages. */
  setupStep?: SetupStepName;
  /** The `skill.sources` answer (FB4-T04); absent = no sources. */
  skillSources?: { skills: SeedClaudeSkill[]; sources: { id: string; displayName: string; status: 'ok' | 'not_available' }[] };
  /** The skill the Skills page opens with selected (its editor panel shows). */
  selectedSkill?: string;
  /** The screen is a static specimen sheet: the live run renders it on the seeded store. */
  specimen?: boolean;
  /** Key drafts the setup opens with (the reference's typed-in fields). */
  initialValues?: Record<string, string>;
}

const T = 1_700_000_000_000;
const GB = 1_000_000_000; // decimal, as the Storage step counts (formatBytes)
export const SEED_CLAUDE_PATH = '/usr/local/bin/claude';

const settings = (completed: boolean): AppSnapshot['settings'] => ({
  'llm.default': 'claude-cli',
  'llm.claude-cli': { path: '', model: '', effort: '', inheritUserConfig: false, configDir: '' },
  'llm.status': null,
  'llm.usageLimits': null,
  defaults: { imageModel: null, videoModel: null, aspect: null, resolution: null, duration: null, draft: false },
  'onboarding.completedAt': completed ? T : null,
  'dev.flags': {},
  'ui.outlineCollapsed': false,
  'ui.openTabs': [],
  lastExportDir: null,
  'ui.rightPanelCollapsed': false,
  'models.disabled': [],
  'skills.disabled': [],
  'skills.added': {},
  'skills.imported': {},
  'skills.selection.studio.refinePrompt': [],
  'tracker.latencyEwma': {},
  'provider.byteplus.assetProjectName': 'default',
  'provider.byteplus.assetTier': 'entry',
  'llm.concurrency': 2,
  'updates.check': true,
  'updates.channel': 'latest',
});

type KeyRow = AppSnapshot['providers'][number];
const app = (completed: boolean, keys: KeyRow[], signedIn: boolean): AppSnapshot => ({
  settings: settings(completed),
  providers: keys,
  llm: { backend: 'claude-cli', installed: true, version: null, compatibility: 'ok', auth: signedIn ? 'signed_in' : 'signed_out' },
  connectivity: null,
  lastSeq: 0,
});

const detect = (signedIn: boolean): BackendStatus => ({
  backend: 'claude-cli',
  status: 'installed',
  version: null,
  path: SEED_CLAUDE_PATH,
  source: 'login-shell',
  missingFlags: [],
  elapsedMs: 0,
  overrideIgnored: false,
  auth: signedIn ? 'signed_in' : 'signed_out',
});

const BYTEPLUS_KEY: KeyRow = { provider: 'byteplus', kind: 'api_key', last4: 'a91f', status: 'valid', testedAt: T };
const REJECTED_KEY: KeyRow = { provider: 'minimax', kind: 'api_key', last4: '3c07', status: 'invalid', testedAt: T };

const row = (r: Partial<SeedProviderRow> & Pick<SeedProviderRow, 'id' | 'name'>): SeedProviderRow => ({
  modelSummary: '',
  state: 'not_connected',
  reason: null,
  last4: null,
  testedAt: null,
  waitingJobs: 0,
  running: 0,
  spend: null,
  ...r,
});
// providers-list.html: BytePlus works (running 1, spend $42.10), Kling paused (3 jobs waiting), MiniMax rejected.
const LIST_ROWS: SeedProviderRow[] = [
  row({ id: 'byteplus', name: 'BytePlus', modelSummary: 'Seedance 2.5, Seedream 4.0', state: 'connected', last4: 'a91f', testedAt: T, running: 1, spend: 42.1 }),
  row({ id: 'kling', name: 'Kling', state: 'paused', reason: 'quota_exhausted', waitingJobs: 3 }),
  row({ id: 'minimax', name: 'MiniMax', state: 'rejected', reason: 'auth_invalid' }),
];
// providers-empty.html: no key is saved (the page is empty), yet the reference's status bar draws BytePlus working and Kling paused
// (A-62), so those two rows answer `provider.list` as drawn; "Available" names the three.
const EMPTY_ROWS: SeedProviderRow[] = [
  row({ id: 'byteplus', name: 'BytePlus', state: 'connected', last4: 'a91f', testedAt: T }),
  row({ id: 'kling', name: 'Kling', state: 'paused', reason: 'quota_exhausted', waitingJobs: 3 }),
  row({ id: 'minimax', name: 'MiniMax' }),
];
// setup-a3-providers.html: BytePlus key works (ends in a91f), Kling no key, MiniMax rejected (key ends in 3c07).
const SETUP_ROWS: SeedProviderRow[] = [
  row({ id: 'byteplus', name: 'BytePlus', modelSummary: 'Seedance video, Seedream image', state: 'connected', last4: 'a91f', testedAt: T }),
  row({ id: 'kling', name: 'Kling', modelSummary: 'Kling video' }),
  row({ id: 'minimax', name: 'MiniMax', modelSummary: 'Hailuo video', state: 'rejected', reason: 'auth_invalid', last4: '3c07' }),
];

const INSTRUCTIONS = `Write Seedance prompts as one paragraph.
Start with the subject and the action, then the camera move, then light and lens.
Keep each shot to a single beat. No dialogue, no on-screen text.
Name characters by their sheet name so the references stay attached.`;
// `addedAt` falls by row so the reference's order is the newest-first order (Q28).
const skill = (n: number, name: string, description: string, builtIn: boolean, instructions = '', enabled = true): SeedSkillRow => ({
  name,
  description,
  builtIn,
  enabled,
  instructions,
  addedAt: new Date(Date.UTC(2026, 10, 30 - n)).toISOString(),
});
// skills-list-editor.html: the editor is open on "Seedance prompt style"; the other rows draw no instructions.
const SKILLS: SeedSkillRow[] = [
  skill(0, 'Cinematic shot prompts', 'Turns a shot idea into camera, light and lens language.', true),
  skill(1, 'Seedance prompt style', 'One paragraph, one beat per shot.', false, INSTRUCTIONS),
  skill(2, 'Character sheet layout', 'Front without head, back with head, and face in one image.', true),
  skill(3, 'Prop sheet angles', 'One image of the prop from several angles.', true),
  skill(4, 'Dialogue-free scenes', 'Keeps shots silent and describes action only.', false, '', false),
];
const claudeSkill = (name: string, description: string, plugin: string | null, relevance: SeedClaudeSkill['relevance'], reason: string | null = null, override: SeedClaudeSkill['override'] = null): SeedClaudeSkill => ({
  id: `claude-code:${name}`,
  name,
  description,
  plugin,
  relevance,
  reason,
  override,
  added: false,
  updateAvailable: false,
});
// skills-list-editor.html status bar: BytePlus works, Kling paused (no MiniMax item).
const SKILLS_ROWS: SeedProviderRow[] = LIST_ROWS.slice(0, 2);

// Ready's storage row (DL-95): 412 GB free; its k-progress__fill is 18 % wide, the used share (total - free) / total (U45), so total = free / 0.82.
const FREE = { path: '/Users/hassan/Kine', freeBytes: 412 * GB, totalBytes: Math.round((412 * GB) / 0.82), writable: true };
const setup = (step: SetupStepName, signedIn: boolean): S6Seed => ({
  app: app(false, [BYTEPLUS_KEY, REJECTED_KEY], signedIn),
  providers: SETUP_ROWS,
  skills: [],
  llmDetect: detect(signedIn),
  freeSpace: FREE,
  setupStep: step,
});
const page = (providers: SeedProviderRow[], skills: SeedSkillRow[], keys: KeyRow[], running = 2): S6Seed => ({
  running,
  app: app(true, keys, true),
  usage: STATUS_BAR_USAGE,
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
  'setup-a5-ready': setup('done', true),
  'providers-list': {
    ...page(LIST_ROWS, [], [BYTEPLUS_KEY]),
    models: [
      { id: 'seedream-4.0', provider: 'byteplus', displayName: 'Seedream 4.0', modality: 'image' },
      { id: 'seedance-2.5', provider: 'byteplus', displayName: 'Seedance 2.5', modality: 'video' },
    ],
  },
  'settings-page': page(LIST_ROWS, [], [BYTEPLUS_KEY]),
  'providers-empty': page(EMPTY_ROWS, [], []),
  'providers-add-dialog': page(EMPTY_ROWS, [], []),
  // The skills page opens with the Yours skill "Seedance prompt style" selected (S6LiveFixture clicks its row), so the editor panel is drawn.
  'skills-list-editor': { ...page(SKILLS_ROWS, SKILLS, [BYTEPLUS_KEY]), selectedSkill: 'Seedance prompt style' },
  // FB4-T04: the Skills page with the From Claude Code group, no skill selected.
  'skills-from-claude': {
    ...page(SKILLS_ROWS, SKILLS, [BYTEPLUS_KEY]),
    skillSources: {
      sources: [{ id: 'claude-code', displayName: 'Claude Code', status: 'ok' }],
      skills: [
        claudeSkill('storyboard-helper', 'Plans a storyboard from a scene list.', null, 'relevant'),
        { ...claudeSkill('shot-lens-notes', 'Lens and framing notes per shot.', 'fake-plugin', 'relevant'), added: true, updateAvailable: true },
        claudeSkill('tax-filing', 'Prepares yearly tax forms.', null, 'hidden', 'Accounting, not film work'),
        claudeSkill('git-helper', 'Helps with git history.', null, 'hidden', null, 'hide'),
        claudeSkill('mood-board', 'Collects mood references.', null, 'pending'),
      ],
    },
  },
  'skills-from-claude-unavailable': {
    ...page(SKILLS_ROWS, SKILLS, [BYTEPLUS_KEY]),
    skillSources: { sources: [{ id: 'claude-code', displayName: 'Claude Code', status: 'not_available' }], skills: [] },
  },
  // The two spec sheets are static specimens (rules, row states, key fields); their live runs render the same specimens on a seeded store.
  'setup-spec': { ...setup('welcome', true), specimen: true },
  'providers-skills-spec': { ...page(LIST_ROWS, SKILLS, [BYTEPLUS_KEY]), specimen: true },
};

/** The names `?fixture=` can use for S6 live runs (what an unknown name lists). */
export function s6FixtureNames(): string[] {
  return Object.keys(S6_SEEDS).sort();
}
