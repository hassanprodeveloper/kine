import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as flags from '../store/dev-flags';
import { ProvidersStepView } from './ProvidersStep';
import { BytePlusAssetLibrary, BytePlusAssetLibraryView, runAssetKeyRemove, runAssetKeyTest, type SavedPair } from './BytePlusAssetLibrary';

const AK_VALUE = 'AK-placeholder-0001';
const SK_VALUE = 'SK-placeholder-0002';

const tagOf = (html: string, action: string): string => /<button\b[^>]*>/g[Symbol.match](html)?.find((t) => t.includes(`data-action="${action}"`)) ?? '';
const disabled = (html: string, action: string): boolean => /\bdisabled\b/.test(tagOf(html, action));

const view = (o: Partial<Parameters<typeof BytePlusAssetLibraryView>[0]> = {}) =>
  renderToStaticMarkup(<BytePlusAssetLibraryView ak={null} sk={null} status="untested" akDraft="" skDraft="" {...o} />);

describe('BytePlusAssetLibraryView', () => {
  it('has an Access Key and a Secret Key password field and a Test button, disabled until both are given', () => {
    const html = view();
    expect(html).toContain('Asset library (Advanced Creation Rights)');
    expect(html).toContain('aria-label="BytePlus Access Key"');
    expect(html).toContain('aria-label="BytePlus Secret Key"');
    expect(html.match(/type="password"/g)).toHaveLength(2);
    expect(disabled(html, 'test-asset-keys')).toBe(true);
    expect(disabled(view({ akDraft: 'a', skDraft: 'b' }), 'test-asset-keys')).toBe(false);
    expect(disabled(view({ ak: { last4: 'abcd' }, sk: { last4: 'wxyz' } }), 'test-asset-keys')).toBe(false);
    expect(disabled(view({ ak: { last4: 'abcd' } }), 'test-asset-keys')).toBe(true);
    expect(html.match(/spellCheck="false"/g)).toHaveLength(2);
  });
  it('shows a saved key only as ••••last4 and never a value attribute', () => {
    const html = view({ ak: { last4: 'abcd' }, sk: { last4: 'wxyz' } });
    expect(html).toContain('••••abcd');
    expect(html).toContain('••••wxyz');
    expect(html).not.toMatch(/value="[^"]+"/);
  });
  it.each([
    ['untested', 'Not tested'],
    ['testing', 'Testing'],
    ['valid', 'Access confirmed'],
    ['invalid', 'Rejected'],
  ] as const)('shows the %s status', (status, text) => {
    const html = view({ status });
    expect(html).toContain(`data-status="${status}"`);
    expect(html).toContain(text);
  });
  it('shows an error as an alert', () => {
    expect(view({ error: 'boom' })).toContain('role="alert"');
  });
});

describe('BytePlusAssetLibrary flag gate', () => {
  afterEach(() => vi.restoreAllMocks());
  it('renders nothing while the characters flag is off (the default), the section when it is on', () => {
    expect(renderToStaticMarkup(<BytePlusAssetLibrary client={{ command: vi.fn() }} />)).toBe('');
    const spy = vi.spyOn(flags, 'useDevFlag').mockReturnValue(true);
    const html = renderToStaticMarkup(<BytePlusAssetLibrary client={{ command: vi.fn() }} />);
    expect(html).toContain('data-section="byteplus-asset-library"');
    expect(spy).toHaveBeenCalledWith(flags.CHARACTERS_FLAG);
  });
});

describe('runAssetKeyTest', () => {
  const run = async (command: (type: string, payload: unknown) => unknown, input: { akDraft: string; skDraft: string }) => {
    const seen: SavedPair[] = [];
    let cleared = 0;
    const c = { command: vi.fn(async (t: string, p: unknown) => command(t, p)) } as never;
    await runAssetKeyTest(
      c,
      { ...input, ak: null, sk: null },
      { set: (s) => void seen.push(s), clearAkDraft: () => void cleared++, clearSkDraft: () => void cleared++ },
    );
    return { seen, cleared, calls: (c as { command: ReturnType<typeof vi.fn> }).command.mock.calls };
  };

  it('saves AK then SK, tests with kind access_key, and reports untested -> testing -> valid with last4 only', async () => {
    const { seen, cleared, calls } = await run(
      (t) => (t === 'provider.saveKey' ? { last4: 'abcd', status: 'untested' } : { status: 'valid', testedAt: 1 }),
      { akDraft: AK_VALUE, skDraft: SK_VALUE },
    );
    expect(calls.map((x) => [x[0], (x[1] as { kind?: string }).kind])).toEqual([
      ['provider.saveKey', 'access_key'],
      ['provider.saveKey', 'secret_key'],
      ['provider.testKey', 'access_key'],
    ]);
    expect(cleared).toBe(2);
    expect(seen.map((s) => s.status)).toEqual(['untested', 'untested', 'testing', 'valid']);
    expect(JSON.stringify(seen)).not.toContain(AK_VALUE);
    expect(JSON.stringify(seen)).not.toContain(SK_VALUE);
  });
  it('an invalid result is reported as invalid', async () => {
    const { seen } = await run(() => ({ status: 'invalid', testedAt: 1, last4: null }), { akDraft: 'a', skDraft: 'b' });
    expect(seen.at(-1)?.status).toBe('invalid');
  });
  it('a failed test leaves untested and rethrows', async () => {
    const seen: SavedPair[] = [];
    const c = {
      command: vi.fn(async (t: string) => {
        if (t === 'provider.testKey') throw new Error('offline');
        return { last4: null, status: 'untested' };
      }),
    } as never;
    await expect(
      runAssetKeyTest(c, { akDraft: 'a', skDraft: 'b', ak: null, sk: null }, { set: (s) => void seen.push(s), clearAkDraft: () => {}, clearSkDraft: () => {} }),
    ).rejects.toThrow('offline');
    expect(seen.at(-1)?.status).toBe('untested');
  });
  it('with both keys already saved and no drafts it only tests', async () => {
    const calls: string[] = [];
    const c = { command: vi.fn(async (t: string) => (calls.push(t), { status: 'valid', testedAt: 1 })) } as never;
    await runAssetKeyTest(c, { akDraft: '', skDraft: '', ak: { last4: 'abcd' }, sk: { last4: 'wxyz' } }, { set: () => {}, clearAkDraft: () => {}, clearSkDraft: () => {} });
    expect(calls).toEqual(['provider.testKey']);
  });
});

const ROWS = [
  { id: 'byteplus', name: 'BytePlus', modelSummary: '', state: 'not_connected' as const, last4: null },
  { id: 'kling', name: 'Kling', modelSummary: '', state: 'not_connected' as const, last4: null },
];
describe('ProvidersStepView asset library slot', () => {
  const step = (slot?: React.ReactNode) =>
    renderToStaticMarkup(<ProvidersStepView rows={ROWS} drafts={{}} platform="mac" {...(slot ? { assetLibrary: slot } : {})} />);
  it('shows nothing extra without the slot (flag off)', () => {
    expect(step()).not.toContain('Asset library');
  });
  it('mounts the section inside the BytePlus block, before the other providers', () => {
    const html = step(<BytePlusAssetLibraryView ak={null} sk={null} status="untested" akDraft="" skDraft="" />);
    const bp = html.indexOf('data-provider="byteplus"');
    const lib = html.indexOf('data-section="byteplus-asset-library"');
    expect(bp).toBeGreaterThan(-1);
    expect(lib).toBeGreaterThan(bp);
    expect(lib).toBeLessThan(html.indexOf('data-provider="kling"'));
  });
});

describe('reason hints and Remove (Q-2-70)', () => {
  it('tells wrong keys apart from missing Advanced Creation Rights', () => {
    expect(view({ status: 'invalid', reason: 'auth_invalid' })).toContain('check the keys.');
    expect(view({ status: 'invalid', reason: 'permission_denied' })).toContain('check Advanced Creation Rights.');
    expect(view({ status: 'valid', reason: 'permission_denied' })).not.toContain('asset-key-reason');
  });
  it('carries the reason from the test result', async () => {
    const seen: SavedPair[] = [];
    const c = { command: vi.fn(async () => ({ status: 'invalid', testedAt: 1, reason: 'permission_denied' })) } as never;
    await runAssetKeyTest(c, { akDraft: '', skDraft: '', ak: { last4: 'a' }, sk: { last4: 'b' } }, { set: (s) => void seen.push(s), clearAkDraft: () => {}, clearSkDraft: () => {} });
    expect(seen.at(-1)).toMatchObject({ status: 'invalid', reason: 'permission_denied' });
  });
  it('offers Remove only when a key is saved', () => {
    expect(view()).not.toContain('data-action="remove-asset-keys"');
    expect(view({ ak: { last4: 'abcd' } })).toContain('data-action="remove-asset-keys"');
    expect(view({ sk: { last4: 'abcd' } })).toContain('data-action="remove-asset-keys"');
  });
  it('removes both kinds through provider.removeKey', async () => {
    const calls: unknown[][] = [];
    await runAssetKeyRemove({ command: vi.fn(async (...a: unknown[]) => (calls.push(a), {})) } as never);
    expect(calls).toEqual([
      ['provider.removeKey', { provider: 'byteplus', kind: 'access_key' }],
      ['provider.removeKey', { provider: 'byteplus', kind: 'secret_key' }],
    ]);
  });
  it('a failed save keeps that draft (not cleared) and rethrows', async () => {
    const cleared: string[] = [];
    const c = { command: vi.fn(async () => { throw new Error('save failed'); }) } as never;
    await expect(
      runAssetKeyTest(c, { akDraft: 'a', skDraft: 'b', ak: null, sk: null }, { set: () => {}, clearAkDraft: () => void cleared.push('ak'), clearSkDraft: () => void cleared.push('sk') }),
    ).rejects.toThrow('save failed');
    expect(cleared).toEqual([]);
  });
});
