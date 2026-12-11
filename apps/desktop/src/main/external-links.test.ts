import { describe, expect, it, vi } from 'vitest';
import { isAllowedExternalUrl, openExternalChecked } from './external-links';

describe('external links allow-list', () => {
  it.each([
    'https://code.claude.com/docs/en/overview',
    'https://claude.ai/install.sh',
    'https://docs.byteplus.com/en/docs/x',
    'https://github.com/owner/repo',
    'https://freesound.org/people/someone/sounds/123/',
    'https://github.com/owner/repo/releases/tag/v1.2.0',
    'https://github.com/owner/repo/releases',
  ])('allows %s', (u) => expect(isAllowedExternalUrl(u)).toBe(true));

  it.each([
    'http://github.com/x',
    'javascript:alert(1)',
    'file:///etc/passwd',
    'https://evil.example.com',
    'https://github.com.evil.com',
    'https://sub.github.com',
    'https://user:pw@github.com',
    'https://github.com:8443/x',
    'https://console.byteplus.com',
    'not a url',
    '',
  ])('rejects %s', (u) => expect(isAllowedExternalUrl(u)).toBe(false));

  it('opens allowed urls and drops others with a host-only log', async () => {
    const openExternal = vi.fn(async () => undefined);
    const warn = vi.fn();
    expect(await openExternalChecked('https://github.com/a?token=secret', { openExternal, warn })).toBe(true);
    expect(openExternal).toHaveBeenCalledWith('https://github.com/a?token=secret');
    expect(await openExternalChecked('http://evil.com/a?token=secret', { openExternal, warn })).toBe(false);
    expect(openExternal).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith('openExternal dropped: http://evil.com');
  });
});
