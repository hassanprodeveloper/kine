import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ProviderDetail } from './ProviderDetail';
import type { ProviderRowData } from './ProviderList';
import { concurrencyHelp, concurrencyPatch, tierPatch, ProviderSettingsSection } from './ProviderSettingsSection';

const rows = [
  { family: 'seedance', concurrency: 2, accountTier: 'pro', enabled: true, concurrencyDefault: 3, concurrencyMax: 10 },
  { family: 'kling', concurrency: null, accountTier: null, enabled: true, concurrencyDefault: 3, concurrencyMax: null },
];

describe('ProviderSettingsSection (V14-T09)', () => {
  it('shows the stored value, the default when none, and the maximum help', () => {
    const h = renderToStaticMarkup(<ProviderSettingsSection rows={rows} />);
    expect(h).toContain('value="2"');
    expect(h).toContain('value="3"');
    expect(h).toContain('max="10"');
    expect(h).toContain('Up to 10 at once. Starts at 3.');
    expect(h).toContain('Depends on your account. Starts at 3.');
    expect(concurrencyHelp(rows[1]!)).toBe('Depends on your account. Starts at 3.');
  });
  it('renders nothing without families', () => {
    expect(renderToStaticMarkup(<ProviderSettingsSection rows={[]} />)).toBe('');
  });
  it('builds the provider.updateSettings fields: valid edits only, nothing above the maximum', () => {
    expect(concurrencyPatch(rows[0]!, '4')).toEqual({ concurrency: 4 });
    expect(concurrencyPatch(rows[0]!, '11')).toBeNull();
    expect(concurrencyPatch(rows[0]!, '0')).toBeNull();
    expect(concurrencyPatch(rows[0]!, '2')).toBeNull();
    expect(concurrencyPatch(rows[1]!, '40')).toEqual({ concurrency: 40 });
    expect(tierPatch(rows[0]!, ' team ')).toEqual({ accountTier: 'team' });
    expect(tierPatch(rows[0]!, '')).toEqual({ accountTier: null });
    expect(tierPatch(rows[0]!, 'pro')).toBeNull();
  });
  it('the detail panel carries the section when the row has settings', () => {
    const row: ProviderRowData = { id: 'byteplus', name: 'BytePlus', modelSummary: '', state: 'connected', reason: null, last4: 'a91f', waitingJobs: 0, running: 0, spend: null, settings: rows };
    expect(renderToStaticMarkup(<ProviderDetail row={row} models={[]} now={1} />)).toContain('data-family-settings="seedance"');
    expect(renderToStaticMarkup(<ProviderDetail row={{ ...row, settings: undefined }} models={[]} now={1} />)).not.toContain('data-provider-settings');
  });
});
