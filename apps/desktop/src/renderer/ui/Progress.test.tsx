import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Progress, clampPercent } from './Progress';

const html = (el: React.ReactElement): string => renderToStaticMarkup(el);

describe('Progress (DL-94)', () => {
  it('clamps to 0–100', () => {
    expect([-10, 0, 50, 100, 140, Number.NaN].map(clampPercent)).toEqual([0, 0, 50, 100, 100, 0]);
    expect(html(<Progress value={140} />)).toContain('width:100%');
    expect(html(<Progress value={-10} />)).toContain('width:0%');
  });
  it('carries progressbar aria, no valuenow when indeterminate', () => {
    const d = html(<Progress value={50} />);
    expect(d).toContain('role="progressbar"');
    expect(d).toContain('aria-valuemin="0"');
    expect(d).toContain('aria-valuemax="100"');
    expect(d).toContain('aria-valuenow="50"');
    const i = html(<Progress indeterminate />);
    expect(i).not.toContain('aria-valuenow');
    expect(i).toContain('k-progress--indeterminate');
    expect(i).not.toContain('width:');
  });
  it('tones', () => {
    expect(html(<Progress value={1} tone="success" />)).toContain('k-progress--success');
    expect(html(<Progress value={1} />)).not.toContain('k-progress--success');
  });
});
