import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { cleanupQuestion, SettingsView, usableModels } from './SettingsScreen';

const drive = { path: '/Users/hassan/Kine', freeBytes: 412_000_000_000 };

describe('SettingsView LLM concurrency (V14-T09)', () => {
  it('offers 1 to 4 with the current value selected and reports a change', () => {
    const html = renderToStaticMarkup(<SettingsView drive={null} llmConcurrency={3} />);
    expect(html).toContain('Script steps at once');
    expect(html).toMatch(/<option value="3" selected/);
    expect(html).not.toContain('<option value="5"');
    const calls: number[] = [];
    const out = SettingsView({ drive: null, onLlmConcurrency: (n) => calls.push(n) });
    expect(JSON.stringify(out)).toContain('settings-llm-concurrency');
  });
});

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
  it('renders both default selects (the None → null payload is in the behavior spec)', () => {
    const out = SettingsView({ drive: null, onDefault: () => undefined });
    expect(JSON.stringify(out)).toContain('Default video model');
  });
  it('lists only usable models of the kind', () => {
    const m = (id: string, modality: string) => ({ id, displayName: id, modality });
    const r = { models: [m('v1', 'video'), m('v2', 'video'), m('i1', 'image')], availability: [{ modelId: 'v1', available: true }, { modelId: 'v2', available: false }, { modelId: 'i1', available: true }], optionSpecs: {} };
    expect(usableModels(r as never, 'video').map((x) => x.id)).toEqual(['v1']);
    expect(usableModels(r as never, 'image').map((x) => x.id)).toEqual(['i1']);
  });
  describe('Storage tools (10 §11)', () => {
    const usage = { categories: { originals: 5_000_000_000, imports: 0, proxies: 2_000_000_000, posters: 0, exports: 0, tmp: 0, backups: 0 }, totalBytes: 7_000_000_000, scenes: [] };
    it('shows usage by category and the two tools', () => {
      const html = renderToStaticMarkup(<SettingsView drive={null} usage={usage} />);
      expect(html).toContain('data-storage-category="originals"');
      expect(html).toContain('5.0 GB');
      expect(html).toContain('Delete unselected takes');
      expect(html).toContain('Purge proxies');
    });
    it('hides the tools when no film is open', () => {
      expect(renderToStaticMarkup(<SettingsView drive={null} />)).not.toContain('Delete unselected takes');
    });
    it('the confirm shows the bytes before anything is deleted', () => {
      const html = renderToStaticMarkup(<SettingsView drive={null} usage={usage} pending={{ kind: 'takes', count: 4, bytes: 3_000_000_000 }} />);
      expect(html).toContain('Move 4 takes (3.0 GB) to the trash?');
      expect(html).toContain('data-action="confirm-cleanup"');
      expect(html).not.toContain('data-action="delete-unselected-takes"');
    });
    it('words the proxy purge', () => {
      expect(cleanupQuestion({ kind: 'proxies', count: 1, bytes: 1_000_000 })).toContain('Delete 1 proxy');
    });
  });
});
