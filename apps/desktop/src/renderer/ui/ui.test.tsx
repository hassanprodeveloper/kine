// @vitest-environment jsdom
import { cleanup } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { Badge, EmptyState, ICON, SectionHeader } from './index';

afterEach(cleanup);

const html = (el: React.ReactElement): string => renderToStaticMarkup(el);

describe('ui primitives render the design system classes', () => {
  it('Badge carries a dot beside its word, one modifier per tone', () => {
    expect(html(<Badge tone="accent">Generating</Badge>)).toBe('<span class="k-badge k-badge--brand"><span class="k-dot" aria-hidden="true"></span>Generating</span>');
    expect(html(<Badge tone="success">Ready</Badge>)).toContain('class="k-badge k-badge--success"');
    expect(html(<Badge tone="warning">Paused</Badge>)).toContain('class="k-badge k-badge--warning"');
    expect(html(<Badge tone="danger">Failed</Badge>)).toContain('class="k-badge k-badge--danger"');
    expect(html(<Badge>Waiting</Badge>)).toContain('class="k-badge"><span class="k-dot"');
  });

  it('EmptyState and SectionHeader use k-empty and k-overline', () => {
    expect(html(<EmptyState icon={<i />} title="No takes yet" subtitle="Generate a draft." />)).toBe(
      '<div class="k-empty"><div class="k-empty__icon"><i></i></div><h2 class="k-empty__title">No takes yet</h2><p class="k-empty__text">Generate a draft.</p></div>',
    );
    expect(html(<SectionHeader>Prompt</SectionHeader>)).toBe('<h3 class="k-overline">Prompt</h3>');
  });

  it('icons use stroke 1.75', () => {
    expect(ICON).toEqual({ size: 16, strokeWidth: 1.75 });
  });
});
