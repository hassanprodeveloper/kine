import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ProviderList, ProvidersEmpty, STATE_WORD, type ProviderRowData } from './ProviderList';
import { pausedBanner } from './ProvidersScreen';

const base: ProviderRowData = { id: 'p', name: 'Prov', modelSummary: 'M1, M2', state: 'not_connected', reason: null, last4: null, waitingJobs: 0, running: 0, spend: null };
const html = (over: Partial<ProviderRowData>, offline = false, selected = false): string =>
  renderToStaticMarkup(<ProviderList rows={[{ ...base, ...over }]} selectedId={selected ? 'p' : null} offline={offline} />);

describe('PV1 provider row states: a word and an icon each', () => {
  it('Connected: Key works, check icon, models and the key end', () => {
    const h = html({ state: 'connected', last4: 'a91f' });
    expect(h).toContain('Key works');
    expect(h).toContain('M1, M2 · key ends in');
    expect(h).toContain('a91f');
    expect(h).toContain('k-setup__status--ok');
    expect(h).toContain('lucide-check');
    expect(h).toContain('aria-label="Prov: Connected"');
  });
  it('Paused: reason, waiting jobs, Resume with its icon', () => {
    const h = html({ state: 'paused', reason: 'quota_exhausted', waitingJobs: 3 });
    expect(h).toContain('Out of credits. 3 jobs are waiting.');
    expect(h).toContain('Resume');
    expect(h).toContain('k-setup__status--warn');
    expect(h).toContain('lucide-pause');
    expect(h).toContain('lucide-refresh-cw');
  });
  it('Rejected: provider-named reason, danger badge and alert icon', () => {
    const h = html({ state: 'rejected', reason: 'auth_invalid' });
    expect(h).toContain('Key rejected by Prov. Paste it again.');
    expect(h).toContain('k-setup--bad');
    expect(h).toContain('k-badge--danger');
    expect(h).toContain('Rejected');
    expect(h).toContain('lucide-triangle-alert');
  });
  it('Not connected: "No key" and Add key with its icon, no chevron', () => {
    const h = html({});
    expect(h).toContain('No key');
    expect(h).toContain('Add key');
    expect(h).toContain('lucide-plus');
    expect(h).not.toContain('lucide-chevron-right');
  });
  it('Offline: a Paused badge and the offline line, never an error', () => {
    const h = html({ state: 'connected', last4: 'a91f' }, true);
    expect(h).toContain("You&#x27;re offline. Test the key when you&#x27;re back online.");
    expect(h).toContain('Paused');
    expect(h).not.toContain('k-setup--bad');
  });
  it('the selected row is the kit selected item; the list is named Providers; the four words are PV1s', () => {
    const h = html({ state: 'connected', last4: 'a91f' }, false, true);
    expect(h).toContain('aria-selected="true"');
    expect(h).toContain('aria-label="Providers"');
    expect(h).not.toContain('k-setup--sel');
    expect(html({ state: 'connected', last4: 'a91f' })).toContain('aria-selected="false"');
    expect(Object.values(STATE_WORD)).toEqual(['Connected', 'Paused', 'Rejected', 'Not connected']);
  });
});

describe('empty state and banner', () => {
  it('draws the copy and the available provider names', () => {
    const h = renderToStaticMarkup(<ProvidersEmpty available={['BytePlus', 'Kling']} />);
    expect(h).toContain('No providers yet');
    expect(h).toContain('Available: BytePlus, Kling');
    expect(h).toContain('Add provider');
  });
  it('the banner names the paused provider with its reason and waiting jobs', () => {
    const b = pausedBanner([base, { ...base, id: 'kling', name: 'Kling', state: 'paused', reason: 'quota_exhausted', waitingJobs: 3 }], () => undefined);
    expect(b?.text).toBe('Kling is paused: out of credits. 3 jobs are waiting.');
    expect(b?.priority).toBe(3);
    expect(pausedBanner([base], () => undefined)).toBeNull();
  });
});
