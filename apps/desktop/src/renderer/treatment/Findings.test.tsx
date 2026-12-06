// @vitest-environment jsdom
import { act, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { Findings, NO_SOURCE_TEXT, findingsError } from './Findings';

describe('Treatment findings (SQ-12)', () => {
  it('lists story and differ messages', () => {
    const out = renderToStaticMarkup(
      <Findings story={[{ code: 'no_hook', message: 'No hook in the first seconds.' }]} differ={[{ code: 'similar_logline', message: 'Close to "Fox film".', score: 0.7 }]} />,
    );
    expect(out).toContain('No hook in the first seconds.');
    expect(out).toContain('Close to &quot;Fox film&quot;.');
    expect(out.match(/data-testid="finding"/g)).toHaveLength(2);
  });
  it('empty lists show an empty state; null shows loading', () => {
    const out = renderToStaticMarkup(<Findings story={[]} differ={[]} />);
    expect(out).toContain('No story findings.');
    expect(out).toContain('No similar films found.');
    vi.useFakeTimers();
    const { container } = render(<Findings story={null} differ={null} />);
    expect(container.textContent).not.toContain('Loading…');
    act(() => { vi.advanceTimersByTime(200); });
    expect(container.textContent).toContain('Loading…');
    vi.useRealTimers();
  });
  it('no_source shows the hint', () => {
    expect(findingsError(new Error('no_source: nothing'))).toBe(NO_SOURCE_TEXT);
    expect(renderToStaticMarkup(<Findings story={null} differ={null} differError={NO_SOURCE_TEXT} />)).toContain('Write a premise or a script first.');
  });
});
