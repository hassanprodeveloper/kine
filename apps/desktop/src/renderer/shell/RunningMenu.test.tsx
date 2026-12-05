import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { elapsedLabel, RunningMenu } from './RunningMenu';
import { UsagePop } from './UsageMenu';

const NOW = 1_700_000_000_000;
const item = (o: object) => ({ attemptId: 'a', kind: 'sheet' as const, label: 'Ali · default', modelName: 'Seedream 4.0', state: 'generating' as const, startedAt: NOW - 2 * 60_000, target: {}, ...o });
const html = (groups: Parameters<typeof RunningMenu>[0]['groups']): string => renderToStaticMarkup(<RunningMenu groups={groups} now={NOW} subjectKind={() => 'location'} onPick={() => undefined} />);

describe('RunningMenu (DL-83)', () => {
  it('draws the wide menu, a head per project and a row per generation', () => {
    const h = html([
      { projectId: 'p1', projectName: 'The Last Ferry', items: [item({}), item({ attemptId: 'b', kind: 'shot_video', label: 'S02 · Shot 2', state: 'downloading', startedAt: NOW - 90 * 60_000 })] },
      { projectId: 'studio', projectName: 'Studio', items: [item({ attemptId: 'c', kind: 'studio', label: 'A ferry', state: 'submitting' })] },
    ]);
    expect(h).toContain('class="k-menu k-menu--wide"');
    expect(h).toContain('Running generations');
    expect(h).toContain('The Last Ferry');
    expect(h).toContain('Studio');
    expect(h).toContain('Ali · default');
    expect(h).toContain('Seedream 4.0');
    expect(h).toContain('Generating');
    expect(h).toContain('Downloading');
    expect(h).toContain('Submitting');
    expect(h).toContain('>2m<');
    expect(h).toContain('>1h<');
    expect(h.match(/data-testid="running-row"/g)).toHaveLength(3);
  });
  it('the popover can pin its right edge to the item, so it stays inside the window', () => {
    expect(renderToStaticMarkup(<UsagePop align="end">x</UsagePop>)).toContain('data-align="end"');
    expect(renderToStaticMarkup(<UsagePop>x</UsagePop>)).toContain('data-align="start"');
  });
  it('says so when nothing runs', () => {
    expect(html([])).toContain('No generations running');
  });
  it('formats elapsed time as minutes then hours', () => {
    expect(elapsedLabel(NOW - 59 * 60_000, NOW)).toBe('59m');
    expect(elapsedLabel(NOW - 61 * 60_000, NOW)).toBe('1h');
    expect(elapsedLabel(NOW + 5_000, NOW)).toBe('0m');
  });
});
