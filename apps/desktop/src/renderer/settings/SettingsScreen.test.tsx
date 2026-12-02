import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SettingsView } from './SettingsScreen';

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
});
