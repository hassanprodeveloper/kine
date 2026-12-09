import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FromClaudeGroup } from './FromClaudeGroup';
import type { ClaudeSkills } from './useClaudeSkills';

const noop = (): void => undefined;
const html = (data: ClaudeSkills | null): string => renderToStaticMarkup(<FromClaudeGroup data={data} scanning={false} onRefresh={noop} onSetRelevance={noop} onAdd={noop} refused={{}} />);

describe('FromClaudeGroup', () => {
  it('draws nothing without sources', () => {
    expect(html(null)).toBe('');
    expect(html({ skills: [], sources: [] })).toBe('');
  });
  it('draws a description with markup as text', () => {
    const out = html({
      sources: [{ id: 'c', displayName: 'Claude Code', status: 'ok' }],
      skills: [{ id: 'c:a', name: 'a', description: '<b>x</b>', plugin: null, relevance: 'relevant', reason: null, override: null, added: false, updateAvailable: false }],
    });
    expect(out).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(out).not.toContain('<b>x</b>');
  });
  it('shows Add to Kine, Added and Update available by row state', () => {
    const base = { plugin: null, relevance: 'relevant' as const, reason: null, override: null };
    const out = html({
      sources: [{ id: 'c', displayName: 'Claude Code', status: 'ok' }],
      skills: [
        { ...base, id: 'c:a', name: 'a', description: 'd', added: false, updateAvailable: false },
        { ...base, id: 'c:b', name: 'b', description: 'd', added: true, updateAvailable: true },
      ],
    });
    expect(out).toContain('aria-label="Add a to Kine"');
    expect(out).not.toContain('aria-label="Add b to Kine"');
    expect(out).toContain('Update available');
    expect(out).toContain('Add all relevant');
  });
});
