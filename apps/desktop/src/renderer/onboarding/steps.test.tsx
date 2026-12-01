import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CliStepView } from './CliStep';
import OnboardingScreen from './OnboardingScreen';
import { SetupFrame, SetupSteps, STEPPER_STEPS } from './SetupFrame';
import { WELCOME_FACTS, WelcomeStep } from './WelcomeStep';
import { claudeCheckOf, DoneStepView, openBlocker, providersSentence, readyLead } from './DoneStep';
import { connectedCount, DPAPI_NOTICE, maskKey, ProvidersStepView, testProviderKey, type SetupProvider } from './ProvidersStep';
import { formatBytes, StorageStepView, storageReady, usedPercent, WARN_FREE_BYTES, type DriveInfo } from './StorageStep';

const ROWS: SetupProvider[] = [
  { id: 'byteplus', name: 'BytePlus', modelSummary: 'Seedance video, Seedream image', state: 'connected', last4: 'a91f' },
  { id: 'kling', name: 'Kling', modelSummary: 'Kling video', state: 'not_connected', last4: null },
  { id: 'minimax', name: 'MiniMax', modelSummary: 'Hailuo video', state: 'rejected', last4: '3c07' },
];
const providers = (o: Partial<Parameters<typeof ProvidersStepView>[0]> = {}) =>
  renderToStaticMarkup(<ProvidersStepView rows={ROWS} drafts={{}} platform="mac" {...o} />);

describe('ProvidersStepView (O2, O5)', () => {
  it('draws one row per provider with the drawn words and "1 of 3 connected"', () => {
    const html = providers();
    for (const r of ROWS) expect(html).toContain(`data-provider="${r.id}"`);
    expect(html).toContain('Seedance video, Seedream image');
    expect(html).toContain('Key works');
    expect(html).toContain('>No key<');
    expect(html).toContain('Rejected');
    expect(html).toContain('1 of 3 connected');
    expect(html).toContain('Add at least one provider to generate.');
    expect(html).toContain('Ends in a91f. Tested just now.');
    expect(html).toContain('Key rejected by MiniMax. Paste it again.');
    expect(html).toContain('Create a key in your Kling account, then paste it here.');
    expect(html).toContain('k-setup k-setup--bad');
  });
  it('the field holds only the last four of a saved key and a typed key stays in a password field', () => {
    const html = providers({ drafts: { kling: 'typed-secret' } });
    expect(html).toContain('value="••••••••••••a91f"');
    expect(html).toContain('value="••••••••••••3c07"');
    expect(html).not.toMatch(/value="[^"]*(?:a91f)[^"]*"[^>]*>(?!.*)/);
    expect(html.match(/type="password"/g)).toHaveLength(3);
    expect(maskKey('a91f')).toBe('••••••••••••a91f');
  });
  it('Continue needs one connected provider', () => {
    expect(providers()).toMatch(/data-action="continue"(?![^>]*disabled)/);
    const none = providers({ rows: ROWS.map((r) => ({ ...r, state: r.state === 'connected' ? ('not_connected' as const) : r.state })) });
    expect(none).toMatch(/data-action="continue"[^>]*disabled/);
    expect(none).toContain('0 of 3 connected');
    expect(connectedCount(ROWS)).toBe(1);
  });
  it('Replace opens the field; a testing row shows Testing; Windows gets the DPAPI sentence', () => {
    expect(providers()).toContain('data-action="replace-key"');
    expect(providers({ testingId: 'kling' })).toContain('Testing');
    expect(providers({ platform: 'win' })).toContain(DPAPI_NOTICE);
    expect(providers()).not.toContain(DPAPI_NOTICE);
  });
  it('a failure under the field names the provider; an offline test is a pause, not a failure', () => {
    expect(providers({ errors: { kling: 'Key rejected by Kling. Paste it again.' } })).toContain('Key rejected by Kling. Paste it again.');
    expect(providers({ offline: new Set(['kling']) })).toContain("You&#x27;re offline. Test it when you&#x27;re back online.");
  });
  it('the key input is named by its label once, with no doubled word', () => {
    const html = providers();
    expect(html).toContain('for="key-input-kling"');
    expect(html).toContain('id="key-input-kling"');
    expect(html).toContain('>Kling key</label>');
    expect(html).not.toMatch(/key key/);
    expect(html).not.toMatch(/aria-label="[^"]* key"/);
  });
  it('does not offer AK/SK here', () => {
    expect(providers()).not.toMatch(/Access Key|Secret Key|Advanced Creation/i);
  });
});

describe('testProviderKey (O5, A-24)', () => {
  const run = async (handler: (p: never) => unknown, draft: string) => {
    let cleared = 0;
    let restored: string | null = null;
    const { client, calls } = stub({ 'provider.testAndSave': handler });
    const out = await testProviderKey(client, 'kling', draft, { clearDraft: () => cleared++, restoreDraft: (v) => (restored = v) });
    return { out, calls, cleared, restored };
  };
  it('tests the pasted key once through provider.testAndSave, and clears the draft first', async () => {
    const r = await run(() => ({ status: 'valid', last4: 'wxyz', testedAt: 1 }), ' key-abcdef ');
    expect(r.out).toEqual({ kind: 'saved' });
    expect(r.calls).toEqual([{ type: 'provider.testAndSave', payload: { provider: 'kling', value: 'key-abcdef' } }]);
    expect(r.cleared).toBe(1);
  });
  it('an empty draft tests nothing', async () => {
    const r = await run(() => ({}), '  ');
    expect(r.calls).toEqual([]);
    expect(r.cleared).toBe(0);
  });
  it('a rejected key reports the provider-named message and nothing else', async () => {
    const r = await run(() => {
      throw new Error('Key rejected by Kling. Paste it again.');
    }, 'k');
    expect(r.out).toEqual({ kind: 'failed', message: 'Key rejected by Kling. Paste it again.' });
  });
  it('offline pauses: the draft comes back', async () => {
    const r = await run(() => ({ paused: 'offline' }), 'k1');
    expect(r.out).toEqual({ kind: 'offline' });
    expect(r.restored).toBe('k1');
  });
});

const drive = (o: Partial<DriveInfo> = {}): DriveInfo => ({ freeBytes: 412_000_000_000, totalBytes: 502_439_024_390, writable: true, ...o });
const storage = (o: Partial<Parameters<typeof StorageStepView>[0]> = {}) =>
  renderToStaticMarkup(<StorageStepView projectsRoot="/Users/hassan/Kine" drive={drive()} {...o} />);

describe('StorageStepView (O2, U45, Q31)', () => {
  it('draws the folder, Change folder, the used share and the free space', () => {
    const html = storage();
    expect(html).toContain('/Users/hassan/Kine');
    expect(html).toContain('Change folder');
    expect(html).toContain('412 GB free on this drive');
    expect(html).toContain('width:18%');
    expect(usedPercent(drive())).toBe(18);
  });
  it('an unwritable folder shows the Fail state, blocks Continue and renders no sentence (Q31)', () => {
    const html = storage({ drive: drive({ writable: false }) });
    expect(html).toContain('k-setup k-setup--bad');
    expect(html).toContain('data-row-state="fail"');
    expect(html).toMatch(/data-action="continue"[^>]*disabled/);
    expect(html).not.toMatch(/not writable|can.t write|cannot write|read-only/i);
    expect(storageReady(drive({ writable: false }))).toBe(false);
  });
  it('a writable folder enables Continue; an unmeasured one waits', () => {
    expect(storage()).toMatch(/data-action="continue"(?![^>]*disabled)/);
    expect(storage({ drive: null })).toMatch(/data-action="continue"[^>]*disabled/);
  });
  it('warns below 50 GB and not at or above it', () => {
    expect(storage({ drive: drive({ freeBytes: WARN_FREE_BYTES - 1 }) })).toContain('Less than 50 GB');
    expect(storage({ drive: drive({ freeBytes: WARN_FREE_BYTES }) })).not.toContain('Less than 50 GB');
  });
  it('formats sizes in decimal units', () => {
    expect(formatBytes(999)).toBe('999 B');
    expect(formatBytes(1_500_000_000)).toBe('1.5 GB');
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

const done = (o: Partial<Parameters<typeof DoneStepView>[0]> = {}) =>
  renderToStaticMarkup(<DoneStepView claude="ready" providers={ROWS} projectsRoot="/Users/hassan/Kine" drive={drive()} {...o} />);

describe('DoneStepView, Ready (O2, U43, U44)', () => {
  it('draws the three summary rows as drawn, with no project creation (C-1)', () => {
    const html = done();
    expect(html).toContain('Kine is ready');
    expect(html).toContain('You can generate with BytePlus now. Add the other providers any time in Settings.');
    expect(html).toContain('Installed and signed in');
    expect(html).toContain('BytePlus is connected. Kling has no key and MiniMax rejected its key.');
    expect(html).toContain('1 of 3');
    expect(html).toContain('412 GB free');
    expect(html).toContain('data-action="add-provider"');
    expect(html).toContain('data-action="back"');
    expect(html).not.toMatch(/Blank project|Sample script|first project/);
    expect(html).toMatch(/data-action="open-kine"(?![^>]*disabled)/);
    expect(html).not.toContain('open-reason');
  });
  it('builds sentences for connected, no-key and rejected providers (U44)', () => {
    expect(providersSentence(ROWS)).toBe('BytePlus is connected. Kling has no key and MiniMax rejected its key.');
    expect(providersSentence([ROWS[0]!, { ...ROWS[1]!, state: 'connected' }])).toBe('BytePlus and Kling are connected.');
    expect(providersSentence([ROWS[1]!, ROWS[2]!])).toBe('Kling has no key and MiniMax rejected its key.');
    expect(readyLead([ROWS[0]!, { ...ROWS[1]!, state: 'connected' }])).toBe('You can generate with BytePlus and Kling now. Add the other providers any time in Settings.');
  });
  it('Open Kine is disabled with the failing row\'s reason (U43); an unwritable folder has no reason (Q31)', () => {
    const noKey = done({ providers: ROWS.map((r) => ({ ...r, state: 'not_connected' as const })) });
    expect(noKey).toMatch(/data-action="open-kine"[^>]*disabled/);
    expect(noKey).toContain('Add at least one provider to generate.');
    const out = done({ claude: 'signed_out' });
    expect(out).toMatch(/data-action="open-kine"[^>]*disabled/);
    expect(out).toContain('Sign in to continue');
    const bad = done({ drive: drive({ writable: false }) });
    expect(bad).toMatch(/data-action="open-kine"[^>]*disabled/);
    expect(bad).not.toContain('open-reason');
    expect(openBlocker('ready', ROWS, drive({ writable: false }))).toBe('');
    expect(openBlocker('not_installed', ROWS, drive())).toBe('Not installed');
    expect(openBlocker('ready', ROWS, drive())).toBeNull();
  });
  it('claude status maps from the snapshot', () => {
    expect(claudeCheckOf({ installed: true, compatibility: 'ok', auth: 'signed_in' })).toBe('ready');
    expect(claudeCheckOf({ installed: true, auth: 'signed_out' })).toBe('signed_out');
    expect(claudeCheckOf({ installed: true, compatibility: 'outdated', auth: 'signed_in' })).toBe('outdated');
    expect(claudeCheckOf({ installed: false })).toBe('not_installed');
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
      done(),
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
      expect(html).toContain('data-step="providers"');
      expect(html).toContain('data-step-state="current"');
      expect(renderToStaticMarkup(<OnboardingScreen />)).toContain('data-step="welcome"');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
