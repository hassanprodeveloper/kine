import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { pickBanner } from '../shell/Banner';
import { offlineBanner, providerPausedBanner, setupBanner } from '../shell/live-status';
import { ProviderDetail } from './ProviderDetail';
import type { ProviderRowData } from './ProviderList';
import { detailModels } from './ProvidersScreen';
import { removeKeyText, removeKeyTitle } from './RemoveKeyDialog';

const row: ProviderRowData = { id: 'byteplus', name: 'BytePlus', modelSummary: '', state: 'connected', reason: null, last4: 'a91f', testedAt: 1000, waitingJobs: 0, running: 1, spend: null };
const models = [{ id: 'm1', name: 'Seedance 2.5', kind: 'Video' as const, on: true }, { id: 'm2', name: 'Seedream 4.0', kind: 'Image' as const, on: false }];
const html = (over: Partial<ProviderRowData> = {}, offline = false): string => renderToStaticMarkup(<ProviderDetail row={{ ...row, ...over }} models={models} offline={offline} now={1000} />);

describe('PV5 spend only when reported', () => {
  it('hides This month when spend is null, shows it when reported', () => {
    expect(html()).not.toContain('This month');
    expect(html({ spend: 42.1 })).toContain('This month');
    expect(html({ spend: 42.1 })).toContain('$42.10');
    expect(html()).toContain('Spend is shown only when the provider reports it.');
    expect(html()).toContain('Running now');
    expect(html()).toContain('1 generation<');
  });
});

describe('detail panel (PV2, PV3)', () => {
  it('masks the key, says Just now, one k-model row and one switch per model', () => {
    const h = html();
    expect(h).toContain('••••••••a91f');
    expect(h).toContain('Just now');
    expect(h.match(/class="k-model"/g)).toHaveLength(2);
    expect(h).toContain('aria-label="Use Seedance 2.5"');
    expect(h).toContain('aria-label="Use Seedream 4.0"');
    expect(h.match(/role="switch"/g)).toHaveLength(2);
    expect(h.match(/type="checkbox"[^>]*checked=""|checked=""[^>]*type="checkbox"/g)).toHaveLength(1);
    expect(h).toContain('Turned-off models are hidden from the model menus.');
    for (const w of ['Test key', 'Replace', 'Remove key']) expect(h).toContain(w);
  });
  it('lists a provider models from the catalog, video first, with the disabled ones off', () => {
    const all = [
      { id: 'a', provider: 'byteplus' as const, displayName: 'Seedream 4.0', modality: 'image' as const },
      { id: 'b', provider: 'byteplus' as const, displayName: 'Seedance 2.5', modality: 'video' as const },
      { id: 'c', provider: 'kling' as const, displayName: 'Kling', modality: 'video' as const },
    ];
    expect(detailModels(all, 'byteplus', ['a']).map((m) => [m.name, m.kind, m.on])).toEqual([['Seedance 2.5', 'Video', true], ['Seedream 4.0', 'Image', false]]);
  });
  it('remove-key dialog copy names the models that disappear', () => {
    expect(removeKeyTitle('BytePlus')).toBe('Remove BytePlus key?');
    expect(removeKeyText(['Seedance 2.5', 'Seedream 4.0'])).toBe('Seedance 2.5 and Seedream 4.0 will disappear from the model menus. History stays. You can add the key again any time.');
  });
});

describe('PV6 offline is a pause, never a failure', () => {
  it('shows Paused and the offline line, no rejected or failed copy', () => {
    const h = html({}, true);
    expect(h).toContain('Paused');
    expect(h).toContain("You&#x27;re offline. Test the key when you&#x27;re back online.");
    expect(h).not.toMatch(/Rejected|rejected|failed|Failed/);
  });
});

describe('banners (PV4, O3, G4)', () => {
  const paused = { id: 'kling', name: 'Kling', state: 'paused' as const, reason: 'quota_exhausted' as const, waitingJobs: 3 };
  it('names the provider, the reason and the waiting jobs, with Resume', () => {
    const b = providerPausedBanner([paused], () => undefined);
    expect(b?.text).toBe('Kling is paused: out of credits. 3 jobs are waiting.');
    expect(b?.action?.label).toBe('Resume');
  });
  it('a rejected key reads "key rejected" (A-26); singular job', () => {
    const b = providerPausedBanner([{ ...paused, state: 'rejected', reason: 'auth_invalid', waitingJobs: 1 }], () => undefined);
    expect(b?.text).toBe('Kling is paused: key rejected. 1 job is waiting.');
  });
  it('Resume calls its handler once with the provider id', () => {
    const seen: string[] = [];
    providerPausedBanner([paused], (id) => seen.push(id))?.action?.onClick();
    expect(seen).toEqual(['kling']);
  });
  it('no banner when nothing is paused', () => {
    expect(providerPausedBanner([{ ...paused, state: 'connected', reason: null }], () => undefined)).toBeNull();
  });
  it('one banner at a time: offline wins over the provider banner, which wins over the Skip banner', () => {
    const p = providerPausedBanner([paused], () => undefined);
    const off = offlineBanner({ device: 'offline', paused: 0 } as never);
    const skip = setupBanner(true, null, () => undefined);
    expect(pickBanner([p, off, skip])?.id).toBe('offline');
    expect(pickBanner([p, skip])?.id).toBe('provider-paused-kling');
    expect(pickBanner([skip])?.id).toBe('setup-unfinished');
  });
  it('the Skip banner shows only after Skip and before setup completes; its link reopens setup', () => {
    expect(setupBanner(false, null, () => undefined)).toBeNull();
    expect(setupBanner(true, 123, () => undefined)).toBeNull();
    let n = 0;
    const b = setupBanner(true, null, () => n++);
    expect(b?.text).toBe('Setup is not finished.');
    expect(b?.action?.label).toBe('Finish setup');
    b?.action?.onClick();
    expect(n).toBe(1);
  });
});
