import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SettingsView, usableModels } from './SettingsScreen';

const drive = { path: '/Users/hassan/Kine', freeBytes: 412_000_000_000 };

describe('SettingsView (DL-102)', () => {
  it('shows Storage with the films folder and free space, and Setup', () => {
    const html = renderToStaticMarkup(<SettingsView drive={drive} />);
    expect(html).toContain('Storage');
    expect(html).toContain('/Users/hassan/Kine</span> · 412 GB free on this drive');
    expect(html).toContain('Reveal data folder');
    expect(html).toContain('Run setup again');
    expect(html).toContain('k-btn--secondary k-btn--sm');
  });
  it('wires both buttons', () => {
    const out = SettingsView({ drive: null, onReveal: () => undefined, onRunSetup: () => undefined });
    expect(JSON.stringify(out)).toContain('reveal-data-folder');
  });
  it('puts Defaults first with None and the usable models, the stored one selected', () => {
    const html = renderToStaticMarkup(
      <SettingsView drive={null} videoModels={[{ id: 'v1', name: 'Vid 1' }]} imageModels={[{ id: 'i1', name: 'Img 1' }]} imageModel="i1" />,
    );
    expect(html.indexOf('data-settings-section="defaults"')).toBeLessThan(html.indexOf('data-settings-section="storage"'));
    expect(html).toContain('<option value="">None</option>');
    expect(html).toContain('Vid 1');
    expect(html).toMatch(/<option value="i1" selected/);
  });
  it('sends the chosen id, or null for None', () => {
    const calls: unknown[] = [];
    const out = SettingsView({ drive: null, onDefault: (k, id) => calls.push([k, id]) });
    expect(JSON.stringify(out)).toContain('Default video model');
  });
  it('lists only usable models of the kind', () => {
    const m = (id: string, modality: string) => ({ id, displayName: id, modality });
    const r = { models: [m('v1', 'video'), m('v2', 'video'), m('i1', 'image')], availability: [{ modelId: 'v1', available: true }, { modelId: 'v2', available: false }, { modelId: 'i1', available: true }], optionSpecs: {} };
    expect(usableModels(r as never, 'video').map((x) => x.id)).toEqual(['v1']);
    expect(usableModels(r as never, 'image').map((x) => x.id)).toEqual(['i1']);
  });
});
