// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { elapsedLabel, RunningMenu } from './RunningMenu';

const NOW = 1_700_000_000_000;
const item = (o: object) => ({ attemptId: 'a', kind: 'sheet' as const, label: 'Ali · default', modelName: 'Seedream 4.0', state: 'generating' as const, startedAt: NOW - 2 * 60_000, target: {}, ...o });
afterEach(cleanup);
const show = (groups: Parameters<typeof RunningMenu>[0]['groups']): HTMLElement => render(<RunningMenu groups={groups} now={NOW} subjectKind={() => 'location'} onPick={() => undefined} />).container;

describe('RunningMenu (DL-83)', () => {
  it('draws the wide menu, a head per project and a row per generation', () => {
    const c = show([
      { projectId: 'p1', projectName: 'The Last Ferry', items: [item({}), item({ attemptId: 'b', kind: 'shot_video', label: 'S02 · Shot 2', state: 'downloading', startedAt: NOW - 90 * 60_000 })] },
      { projectId: 'studio', projectName: 'Studio', items: [item({ attemptId: 'c', kind: 'studio', label: 'A ferry', state: 'submitting' })] },
    ]);
    const menu = screen.getByRole('menu', { name: 'Running generations' });
    expect(menu.textContent).toContain('The Last Ferry');
    expect(menu.textContent).toContain('Studio');
    for (const s of ['Ali · default', 'Seedream 4.0', 'Generating', 'Downloading', 'Submitting', '2m', '1h']) expect(c.textContent).toContain(s);
    expect(screen.getAllByRole('menuitem')).toHaveLength(3);
    expect(screen.getAllByRole('group')).toHaveLength(3);
  });
  it('says so when nothing runs', () => {
    show([]);
    expect(screen.getByText('No generations running')).toBeTruthy();
  });
  it('formats elapsed time as minutes then hours', () => {
    expect(elapsedLabel(NOW - 59 * 60_000, NOW)).toBe('59m');
    expect(elapsedLabel(NOW - 61 * 60_000, NOW)).toBe('1h');
    expect(elapsedLabel(NOW + 5_000, NOW)).toBe('0m');
  });
});
