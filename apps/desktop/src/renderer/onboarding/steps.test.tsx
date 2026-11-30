import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CliStepView } from './CliStep';
import OnboardingScreen from './OnboardingScreen';
import { SetupFrame, SetupSteps, STEPPER_STEPS } from './SetupFrame';
import { WELCOME_FACTS, WelcomeStep } from './WelcomeStep';
import { createFirstProject, DoneStepView, type FirstProjectProgress } from './DoneStep';
import { COMING_LATER, DPAPI_NOTICE, maskKey, ProvidersStepView, runKeyTest, type KeyUiStatus, type SavedKey } from './ProvidersStep';
import { formatBytes, StorageStepView, WARN_FREE_BYTES } from './StorageStep';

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

const noop = (): void => undefined;
const welcome = () => renderToStaticMarkup(<WelcomeStep onContinue={noop} onSkip={noop} />);

describe('setup flow (C-1, O1)', () => {
  it('is Welcome, then Claude Code, Providers, Storage, Ready; no Models step', () => {
    expect(STEPPER_STEPS.map((x) => x.label)).toEqual(['Claude Code', 'Providers', 'Storage', 'Ready']);
    expect(STEPPER_STEPS.map((x) => x.id)).toEqual(['cli', 'providers', 'storage', 'done']);
    const html = renderToStaticMarkup(<SetupFrame step="cli">x</SetupFrame>);
    expect(html).not.toMatch(/Models|Default models/);
  });
  it('Welcome has no left panel; the other steps have "Set up Kine", the stepper and the leave-later note', () => {
    const w = renderToStaticMarkup(<SetupFrame step="welcome">x</SetupFrame>);
    expect(w).not.toContain('k-steps');
    expect(w).not.toContain('<aside');
    const c = renderToStaticMarkup(<SetupFrame step="cli">x</SetupFrame>);
    expect(c).toContain('Set up Kine');
    expect(c).toContain('Four checks before your first generation. About two minutes.');
    expect(c).toContain('You can leave and finish later in Settings, under Setup checklist.');
    expect(c).toContain('k-steps');
  });
  it('renders in a full window with the no-tabs title bar (O1)', () => {
    const html = renderToStaticMarkup(<SetupFrame step="welcome">x</SetupFrame>);
    expect(html).toContain('data-shell="titlebar"');
    expect(html).not.toContain('role="tablist"');
    expect(html).not.toContain('k-tab');
  });
  it('step changes carry no transition or animation (O7, M rules)', () => {
    for (const step of ['welcome', 'cli', 'providers', 'storage', 'done'] as const) {
      expect(renderToStaticMarkup(<SetupFrame step={step}>x</SetupFrame>)).not.toMatch(/transition|animation|animate/i);
    }
  });
});

describe('WelcomeStep (O8, O3)', () => {
  it('states what stays here, what goes to providers and what goes to Anthropic, as drawn', () => {
    const html = welcome();
    expect(WELCOME_FACTS.map((f) => f.title)).toEqual(['Stays on this computer', 'Sent to providers', 'Sent to Anthropic']);
    expect(html.match(/k-fact/g)).toHaveLength(3);
    expect(html).toContain('Projects, generated media and your keys are saved here.');
    expect(html).toContain('Prompts and references go to the provider you choose, only when you press Generate.');
    expect(html).toContain('Script and scene text go to Claude through Claude Code when you ask it to draft.');
    expect(html).toContain('Make a film from a script');
    expect(html).toContain('Setup takes about two minutes.');
    expect(html).toContain('Get started');
  });
  it('shows Skip for now on Welcome and on no other step (U46)', () => {
    expect(welcome()).toContain('Skip for now');
    const others = [
      renderToStaticMarkup(<CliStepView state="signed_out" status={null} platform="mac" />),
      providers(),
      storage(),
      renderToStaticMarkup(<DoneStepView name="Film" />),
    ];
    for (const html of others) expect(html).not.toContain('Skip for now');
  });
});

describe('setup stepper (setup-spec)', () => {
  const stepper = (current: 'cli' | 'providers' | 'storage' | 'done') => renderToStaticMarkup(<SetupSteps current={current} onOpen={noop} />);
  const item = (html: string, id: string): string => html.match(new RegExp(`<div[^>]*data-step-id="${id}"[^>]*>`))?.[0] ?? '';
  it('marks done, current and upcoming steps', () => {
    const html = stepper('storage');
    expect(item(html, 'cli')).toContain('k-step--done');
    expect(item(html, 'providers')).toContain('k-step--done');
    expect(item(html, 'storage')).toContain('k-step--current');
    expect(item(html, 'storage')).toContain('aria-current="step"');
    expect(item(html, 'done')).not.toMatch(/k-step--/);
  });
  it('an upcoming step is not clickable and a done step reopens', () => {
    const html = stepper('providers');
    expect(item(html, 'cli')).toContain('tabindex="0"');
    expect(item(html, 'providers')).not.toContain('tabindex');
    expect(item(html, 'storage')).toContain('aria-disabled="true"');
    expect(item(html, 'storage')).not.toContain('tabindex');
    expect(item(html, 'done')).toContain('aria-disabled="true"');
    // Without a handler (a specimen) no step is interactive.
    expect(renderToStaticMarkup(<SetupSteps current="storage" />)).not.toContain('tabindex');
  });
  it('a done step shows a check, the others their number', () => {
    const html = stepper('storage');
    expect(html.match(/k-icon/g)).toHaveLength(2);
    expect(html).toContain('>3</span>');
    expect(html).toContain('>4</span>');
  });
});

describe('OnboardingScreen values (O7)', () => {
  it('opens at initialStep with initialValues; the screen, not the step, holds the key draft', () => {
    vi.stubGlobal('window', { kine: { post: vi.fn(), onMessage: vi.fn(), onPortReset: vi.fn() } });
    try {
      const html = renderToStaticMarkup(<OnboardingScreen initialStep="providers" initialValues={{ byteplus: 'draft-key' }} />);
      expect(html).toContain('data-provider="byteplus"');
      expect(html).toContain('value="draft-key"');
      expect(html).toContain('data-step-state="current"');
      expect(renderToStaticMarkup(<OnboardingScreen />)).toContain('data-step="welcome"');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
