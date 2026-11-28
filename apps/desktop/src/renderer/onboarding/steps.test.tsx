import type { ModelManifest } from '@kine/schema';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { createFirstProject, DoneStepView, type FirstProjectProgress } from './DoneStep';
import { defaultsError, fieldError, ModelsStepView, saveDefaults, visibleFields, type Availability, type Defaults } from './ModelsStep';
import { COMING_LATER, DPAPI_NOTICE, maskKey, ProvidersStepView, runKeyTest, type KeyUiStatus, type SavedKey } from './ProvidersStep';
import { formatBytes, StorageStepView, WARN_FREE_BYTES } from './StorageStep';

// Renderer tests may not import @kine/core (renderer-no-core): a fixture with the manifest fields the step reads.
// The real Seedance 2.5 manifest is exercised end to end by e2e/onboarding-providers.spec.ts.
const enumParam = (key: string, label: string, def: string, values: string[]) => ({ key, type: 'enum', label, default: def, options: values.map((v) => ({ value: v, label: v })), providerField: key, group: 'basic' });
const seedance = {
  id: 'seedance-2.5',
  provider: 'byteplus',
  displayName: 'Seedance 2.5',
  modality: 'video',
  capabilities: { draft: { kind: 'native' } },
  params: [
    enumParam('resolution', 'Resolution', '720p', ['480p', '720p', '1080p']),
    enumParam('ratio', 'Aspect ratio', '16:9', ['16:9', '9:16']),
    { key: 'duration', type: 'int', label: 'Duration (s)', default: 4, min: 4, max: 30, step: 1, options: [{ value: -1, label: 'Auto' }], providerField: 'duration', group: 'basic' },
    { key: 'generate_audio', type: 'bool', label: 'Generate audio', default: true, providerField: 'generate_audio', group: 'basic' },
    { key: 'watermark', type: 'bool', label: 'Watermark', default: false, providerField: 'watermark', fixed: true },
    { key: 'draft', type: 'bool', label: 'Draft', default: false, providerField: 'draft', hidden: true },
    { key: 'output_format', type: 'enum', label: 'Output format', default: 'mp4', options: [{ value: 'mp4', label: 'MP4' }], providerField: 'output_format', group: 'advanced' },
  ],
} as unknown as ModelManifest;

const providers = (o: Partial<Parameters<typeof ProvidersStepView>[0]> = {}) =>
  renderToStaticMarkup(<ProvidersStepView status="untested" hasKey={false} last4={null} draft="" platform="mac" {...o} />);

describe('ProvidersStepView', () => {
  it('lists BytePlus active and the other four as disabled "coming later" rows', () => {
    const html = providers();
    expect(html).toContain('data-provider="byteplus"');
    for (const n of COMING_LATER) expect(html).toContain(`data-provider="${n.toLowerCase()}"`);
    expect(html.match(/Coming later/g)).toHaveLength(4);
    expect(html.match(/aria-disabled="true"/g)).toHaveLength(4);
  });
  it.each<[KeyUiStatus, string]>([
    ['untested', 'Not tested'],
    ['testing', 'Testing'],
    ['valid', 'Valid'],
    ['invalid', 'Invalid key'],
    ['quota', 'Quota exhausted'],
  ])('shows the %s state', (status, text) => {
    const html = providers({ status, hasKey: true, last4: 'wxyz' });
    expect(html).toContain(`data-status="${status}"`);
    expect(html).toContain(text);
  });
  it('shows a saved key only as ••••last4; a pasted draft lives only in a password field', () => {
    const html = providers({ hasKey: true, last4: 'wxyz' });
    expect(html).toContain('••••wxyz');
    expect(maskKey(null)).toBe('••••');
    expect(html).toContain('type="password"');
    expect(html).not.toMatch(/value="[^"]+"/);
  });
  it('has one primary button and does not offer AK/SK yet', () => {
    const html = providers();
    expect(html.match(/primary/g)).toHaveLength(1);
    expect(html).not.toMatch(/Access Key|Secret Key|Advanced Creation/i);
  });
  it('states the DPAPI sentence on Windows only', () => {
    expect(providers({ platform: 'win' })).toContain(DPAPI_NOTICE);
    expect(providers({ platform: 'mac' })).not.toContain(DPAPI_NOTICE);
  });
  it('disables Test with no key and nothing saved', () => {
    expect(providers()).toMatch(/data-action="test-key"[^>]*disabled/);
    expect(providers({ draft: 'abc' })).not.toMatch(/data-action="test-key"[^>]*disabled/);
  });
});

const values = (o: Partial<Defaults> = {}): Defaults => ({ imageModel: null, videoModel: 'seedance-2.5', aspect: null, resolution: null, duration: null, draft: false, ...o });
const available: Availability[] = [{ modelId: 'seedance-2.5', provider: 'byteplus', available: true }];
const models = (o: Partial<Parameters<typeof ModelsStepView>[0]> = {}) =>
  renderToStaticMarkup(<ModelsStepView models={[seedance]} availability={available} imageModel={null} videoModel="seedance-2.5" values={values()} {...o} />);

describe('ModelsStepView', () => {
  it('shows only the Seedance 2.5 params, with the manifest defaults', () => {
    expect(visibleFields(seedance).map((f) => f.spec.key)).toEqual(['ratio', 'resolution', 'duration']);
    const html = models();
    expect(html).toContain('data-model="seedance-2.5"');
    expect(html).toContain('Aspect ratio');
    expect(html).toContain('Resolution');
    expect(html).toContain('Duration (s)');
    expect(html).toContain('<option value="16:9" selected');
    expect(html).toContain('<option value="720p" selected');
    expect(html).toContain('value="4"');
    // not shown: fixed / hidden / advanced params
    expect(html).not.toMatch(/Watermark|Return last frame|Output format|Execution expiry|Generate audio/);
  });
  it('offers the draft default only for a native-draft model', () => {
    expect(models()).toContain('Make drafts first');
    const noDraft: ModelManifest = { ...seedance, capabilities: { ...seedance.capabilities, draft: { kind: 'none' } } };
    expect(models({ models: [noDraft] })).not.toContain('Make drafts first');
  });
  it('lists only unlocked models and explains when there are none', () => {
    const html = models({ availability: [{ modelId: 'seedance-2.5', provider: 'byteplus', available: false }], videoModel: null });
    expect(html).toContain('data-testid="no-models"');
    expect(html).not.toContain('<option value="seedance-2.5"');
    expect(models()).toContain('<option value="seedance-2.5"');
  });
  it('prefers a stored default over the manifest default', () => {
    expect(models({ values: values({ resolution: '1080p', draft: true }) })).toContain('<option value="1080p" selected');
  });
});

const storage = (o: Partial<Parameters<typeof StorageStepView>[0]> = {}) =>
  renderToStaticMarkup(<StorageStepView projectsRoot="/data/kine" freeBytes={null} {...o} />);

describe('StorageStepView', () => {
  it('warns below 50 GB with the warning tone and not at or above it', () => {
    const low = storage({ freeBytes: WARN_FREE_BYTES - 1 });
    expect(low).toContain('data-low="true"');
    expect(low).toContain('Less than 50 GB');
    expect(low).toMatch(/warn/);
    const ok = storage({ freeBytes: WARN_FREE_BYTES });
    expect(ok).toContain('data-low="false"');
    expect(ok).not.toContain('Less than 50 GB');
  });
  it('shows the chosen folder and the free space', () => {
    const html = storage({ freeBytes: 120_000_000_000 });
    expect(html).toContain('/data/kine');
    expect(html).toContain('Free space: 120 GB');
  });
  it('shows the default location and its free space (and the warning) without a pick', () => {
    const html = storage({ projectsRoot: null, freeBytes: 10_000_000_000 });
    expect(html).toContain('Default location');
    expect(html).toContain('Free space: 10.0 GB');
    expect(html).toContain('Less than 50 GB');
    expect(storage({ projectsRoot: null })).toContain('Checking free space');
  });
  it('formats sizes in decimal units', () => {
    expect(formatBytes(999)).toBe('999 B');
    expect(formatBytes(1_500_000_000)).toBe('1.5 GB');
  });
});

describe('DoneStepView', () => {
  it('offers Blank project (primary) and Sample script, and a skip', () => {
    const html = renderToStaticMarkup(<DoneStepView name="Film" />);
    expect(html).toContain('Blank project');
    expect(html).toContain('Sample script');
    expect(html.match(/primary/g)).toHaveLength(1);
    expect(html).toContain('data-action="skip-project"');
  });
  it('disables creation without a name', () => {
    expect(renderToStaticMarkup(<DoneStepView name="  " />)).toMatch(/data-action="create-blank"[^>]*disabled/);
  });
});

type Call = { type: string; payload: unknown; stream?: string };
function stub(handlers: Record<string, (p: never) => unknown>) {
  const calls: Call[] = [];
  const client = {
    command: vi.fn(async (type: string, payload: unknown, stream?: string) => {
      calls.push({ type, payload, ...(stream !== undefined ? { stream } : {}) });
      const h = handlers[type];
      if (!h) throw new Error(`unexpected ${type}`);
      return h(payload as never);
    }),
  };
  return { client: client as never, calls };
}

describe('createFirstProject (Q-1-101)', () => {
  it('a failed sample paste keeps the id; Retry reuses it and never re-creates', async () => {
    let pastes = 0;
    const { client, calls } = stub({
      'onboarding.complete': () => ({ completedAt: 1 }),
      'project.create': () => ({ id: '01JZZZZZZZZZZZZZZZZZZZZZZZ' }),
      'project.open': () => ({}),
      'script.paste': () => {
        if (++pastes === 1) throw new Error('script.paste failed');
        return {};
      },
    });
    const progress: FirstProjectProgress = {};
    await expect(createFirstProject(client, ' Film ', 'sample', progress)).rejects.toThrow('script.paste failed');
    expect(progress).toEqual({ id: '01JZZZZZZZZZZZZZZZZZZZZZZZ', opened: true });
    expect(await createFirstProject(client, 'Film', 'sample', progress)).toBe('01JZZZZZZZZZZZZZZZZZZZZZZZ');
    const types = calls.map((c) => c.type);
    expect(types.filter((t) => t === 'project.create')).toHaveLength(1);
    expect(types.filter((t) => t === 'project.open')).toHaveLength(1);
    expect(types.filter((t) => t === 'script.paste')).toHaveLength(2);
    expect(calls.find((c) => c.type === 'project.create')?.payload).toEqual({ name: 'Film' });
    expect(calls.find((c) => c.type === 'script.paste')?.stream).toBe('project:01JZZZZZZZZZZZZZZZZZZZZZZZ');
  });
  it('blank does not paste', async () => {
    const { client, calls } = stub({ 'onboarding.complete': () => ({}), 'project.create': () => ({ id: 'p1' }), 'project.open': () => ({}) });
    await createFirstProject(client, 'Film', 'blank', {});
    expect(calls.map((c) => c.type)).toEqual(['onboarding.complete', 'project.create', 'project.open']);
  });
  it('the failure view offers Retry (primary) and Open project anyway', () => {
    const html = renderToStaticMarkup(<DoneStepView name="Film" pasteFailed error="script.paste failed" />);
    expect(html).toContain('script.paste failed');
    expect(html).toContain('data-action="retry-sample"');
    expect(html).toContain('data-action="open-anyway"');
    expect(html).not.toContain('data-action="create-blank"');
    expect(html.match(/primary/g)).toHaveLength(1);
  });
});

describe('runKeyTest', () => {
  const run = async (handlers: Record<string, (p: never) => unknown>, draft: string, last4: string | null = null) => {
    const states: SavedKey[] = [];
    let cleared = 0;
    const { client, calls } = stub(handlers);
    let err: unknown;
    await runKeyTest(client, { draft, last4 }, { setSaved: (x) => states.push(x), clearDraft: () => cleared++ }).catch((e: unknown) => (err = e));
    return { states, cleared, calls, err };
  };
  it('save then test: untested -> testing -> valid, draft cleared, key sent once', async () => {
    const r = await run({ 'provider.saveKey': () => ({ last4: '1234', status: 'untested' }), 'provider.testKey': () => ({ status: 'valid', testedAt: 1 }) }, ' key-abcdefgh1234 ');
    expect(r.states.map((s) => s.status)).toEqual(['untested', 'testing', 'valid']);
    expect(r.states.at(-1)).toEqual({ last4: '1234', status: 'valid' });
    expect(r.cleared).toBe(1);
    expect(r.calls[0]).toEqual({ type: 'provider.saveKey', payload: { provider: 'byteplus', kind: 'api_key', value: 'key-abcdefgh1234' } });
  });
  it.each(['invalid', 'quota'] as const)('maps a %s test result', async (status) => {
    const r = await run({ 'provider.saveKey': () => ({ last4: null, status: 'untested' }), 'provider.testKey': () => ({ status, testedAt: 1 }) }, 'short');
    expect(r.states.at(-1)).toEqual({ last4: null, status });
  });
  it('with no draft it only tests the saved key', async () => {
    const r = await run({ 'provider.testKey': () => ({ status: 'valid', testedAt: 1 }) }, '', '9999');
    expect(r.calls.map((c) => c.type)).toEqual(['provider.testKey']);
    expect(r.cleared).toBe(0);
    expect(r.states.map((s) => s.status)).toEqual(['testing', 'valid']);
  });
  it('a failed test returns to untested and rethrows', async () => {
    const r = await run({ 'provider.saveKey': () => ({ last4: '1234', status: 'untested' }), 'provider.testKey': () => { throw new Error('offline'); } }, 'key-abcdefgh1234');
    expect(r.states.map((s) => s.status)).toEqual(['untested', 'testing', 'untested']);
    expect((r.err as Error).message).toBe('offline');
  });
});

describe('ModelsStep defaults', () => {
  const duration = seedance.params.find((p) => p.key === 'duration')!;
  it('validates duration against min/max and the sentinel option', () => {
    expect(fieldError(duration, 4)).toBeNull();
    expect(fieldError(duration, 30)).toBeNull();
    expect(fieldError(duration, -1)).toBeNull(); // auto sentinel
    expect(fieldError(duration, 0)).toMatch(/between 4 and 30/);
    expect(fieldError(duration, 31)).not.toBeNull();
    expect(fieldError(duration, 4.5)).toMatch(/number/);
    expect(fieldError(duration, Number.NaN)).not.toBeNull();
    expect(defaultsError(seedance, values({ duration: 0 }))).not.toBeNull();
    expect(defaultsError(seedance, values())).toBeNull();
  });
  it('the view shows the error and disables Continue', () => {
    const html = models({ values: values({ duration: 0 }) });
    expect(html).toContain('data-testid="error-duration"');
    expect(html).toMatch(/<button[^>]*primary[^>]*disabled/);
  });
  it('save writes the form values with manifest defaults for untouched fields', async () => {
    const { client, calls } = stub({ 'settings.update': () => ({}) });
    await saveDefaults(client, [seedance], values({ resolution: '1080p', draft: true }));
    expect(calls).toEqual([
      { type: 'settings.update', payload: { patch: { defaults: { imageModel: null, videoModel: 'seedance-2.5', aspect: '16:9', resolution: '1080p', duration: 4, draft: true } } } },
    ]);
  });
  it('save refuses an out-of-range duration and sends nothing', async () => {
    const { client, calls } = stub({ 'settings.update': () => ({}) });
    await expect(saveDefaults(client, [seedance], values({ duration: 0 }))).rejects.toThrow(/Duration/);
    expect(calls).toEqual([]);
  });
});
