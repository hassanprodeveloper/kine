import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AddProviderForm, ADD_PROVIDER_TEXT, KEY_HELP } from './AddProviderDialog';
import type { ProviderRowData } from './ProviderList';

const row = (id: string, name: string, modelSummary: string): ProviderRowData => ({ id, name, modelSummary, state: 'not_connected', reason: null, last4: null, waitingJobs: 0, running: 0, spend: null });
const rows = [row('kling', 'Kling', 'Kling video'), row('minimax', 'MiniMax', 'Hailuo video')];
const html = (initialId?: string): string => renderToStaticMarkup(<AddProviderForm providers={rows} {...(initialId ? { initialId } : {})} onClose={() => undefined} onSaved={() => undefined} />);

describe('Add provider dialog (PV7)', () => {
  it('draws the reference copy, the first provider and its model summary', () => {
    const h = html();
    for (const t of [ADD_PROVIDER_TEXT, 'Provider', 'Kling key', KEY_HELP, 'Cancel', 'Test and save']) expect(h).toContain(t);
    expect(h).toContain('· Kling video');
    expect(h).toContain('type="password"');
  });
  it('opens on the provider of the row Add key was pressed on', () => {
    const h = html('minimax');
    expect(h).toContain('MiniMax key');
    expect(h).toContain('· Hailuo video');
  });
  it('disables Test and save until a key is typed', () => {
    expect(html()).toMatch(/<button[^>]*disabled[^>]*>Test and save/);
  });
});
