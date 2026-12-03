import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AboutSection } from './AboutSection';
import { SettingsView } from './SettingsScreen';

describe('AboutSection (V15-T01)', () => {
  const html = renderToStaticMarkup(<AboutSection version="1.4.0" />);
  it('shows the version, MIT and the notices entry', () => {
    expect(html).toContain('Version 1.4.0');
    expect(html).toContain('MIT');
    expect(html).toContain('Third-party notices');
    expect(html).toContain('licenses/THIRD_PARTY_NOTICES.txt');
  });
  it('shows the ffmpeg source offer with the tarball URL', () => {
    expect(html).toContain('LGPL');
    expect(html).toContain('https://ffmpeg.org/releases/ffmpeg-9.1.tar.xz');
    expect(html).toContain('licenses/ffmpeg/SOURCE-OFFER.md');
  });
  it('names the providers and Anthropic as the only destinations', () => {
    expect(html).toContain('no telemetry');
    for (const n of ['BytePlus', 'Kling', 'MiniMax', 'OpenAI', 'Google', 'Anthropic']) expect(html).toContain(n);
    expect(html).toContain('only places');
  });
  it('says so when the version is not known', () => {
    expect(renderToStaticMarkup(<AboutSection />)).toContain('Version unavailable');
  });
  it('is mounted after Setup on the Settings page', () => {
    const page = renderToStaticMarkup(<SettingsView drive={null} appVersion="1.4.0" />);
    expect(page.indexOf('data-settings-section="setup"')).toBeLessThan(page.indexOf('data-settings-section="about"'));
    expect(page).toContain('Version 1.4.0');
  });
});
