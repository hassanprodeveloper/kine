import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GridList } from '../ui/kit';
import { SkillRow, visibleSkills, type SkillRowData } from './SkillList';

const row = (name: string, builtIn: boolean, addedAt: string, enabled = true): SkillRowData => ({ name, description: `${name} text`, instructions: '', builtIn, enabled, addedAt });
const ROWS = [row('old built', true, '2026-01-01T00:00:00Z'), row('new yours', false, '2026-03-01T00:00:00Z'), row('mid built', true, '2026-02-01T00:00:00Z'), row('mid yours', false, '2026-02-15T00:00:00Z')];

describe('SK2 skill list filters', () => {
  it('All shows every skill, newest first (Q28)', () => {
    expect(visibleSkills(ROWS, 'all').map((r) => r.name)).toEqual(['new yours', 'mid yours', 'mid built', 'old built']);
  });
  it('Built-in and Yours split the list, each newest first', () => {
    expect(visibleSkills(ROWS, 'builtin').map((r) => r.name)).toEqual(['mid built', 'old built']);
    expect(visibleSkills(ROWS, 'yours').map((r) => r.name)).toEqual(['new yours', 'mid yours']);
  });
});

describe('SK2 skill row', () => {
  const html = (r: SkillRowData, selected = false): string =>
    renderToStaticMarkup(
      <GridList aria-label="Skills" selectionMode="single" selectedKeys={selected ? [r.name] : []}>
        <SkillRow row={r} />
      </GridList>,
    );
  it('built-in: lock badge, no Used for badge', () => {
    const h = html(ROWS[0]!);
    expect(h).toContain('Built-in');
    expect(h).toContain('lucide-lock');
    expect(h).not.toContain('Prompt rewrite');
    expect(h).not.toContain('Sheet prompts');
  });
  it('yours: brand badge; selected row is aria-selected; switch reflects enabled', () => {
    const h = html(row('mine', false, 'x', false), true);
    expect(h).toContain('k-badge--brand');
    expect(h).toContain('aria-selected="true"');
    expect(h).toContain('data-skill-row="mine"');
    expect(h).toContain('aria-label="Use mine"');
    expect(h).not.toMatch(/<input[^>]*checked/);
  });
});
