// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Tooltip } from './Tooltip';
import { Badge, Button, EmptyState, ICON, IconButton, Input, NavRow, SectionHeader, TextArea } from './index';

afterEach(cleanup);

const html = (el: React.ReactElement): string => renderToStaticMarkup(el);

describe('ui primitives render the design system classes', () => {
  it('Button maps primary, secondary and ghost onto kit variants', () => {
    const { rerender } = render(<Button variant="primary">Go</Button>);
    expect(screen.getByRole('button', { name: 'Go' }).getAttribute('data-variant')).toBe('primary');
    rerender(<Button>Go</Button>);
    expect(screen.getByRole('button', { name: 'Go' }).getAttribute('data-variant')).toBe('secondary');
    rerender(<Button variant="ghost">Go</Button>);
    expect(screen.getByRole('button', { name: 'Go' }).getAttribute('data-variant')).toBe('quiet');
  });

  it('Button turns k-btn--sm into size sm, keeps other classes and passes attributes through', () => {
    render(<Button className="k-btn--sm nodrag" title="Tip" data-testid="b" aria-label="Named">x</Button>);
    const b = screen.getByRole('button', { name: 'Named' });
    expect(b.getAttribute('data-size')).toBe('sm');
    expect(b.className).toContain('nodrag');
    expect(b.className).not.toContain('k-btn');
    expect(b.getAttribute('type')).toBe('button');
    expect(b.getAttribute('title')).toBe('Tip');
    expect(b.getAttribute('data-testid')).toBe('b');
  });

  it('Button press calls onClick once; disabled does not', () => {
    const fn = vi.fn();
    const { rerender } = render(<Button onClick={fn}>Go</Button>);
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));
    expect(fn).toHaveBeenCalledTimes(1);
    rerender(<Button disabled onClick={fn}>Go</Button>);
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('Badge carries a dot beside its word, one modifier per tone', () => {
    expect(html(<Badge tone="accent">Generating</Badge>)).toBe('<span class="k-badge k-badge--brand"><span class="k-dot" aria-hidden="true"></span>Generating</span>');
    expect(html(<Badge tone="success">Ready</Badge>)).toContain('class="k-badge k-badge--success"');
    expect(html(<Badge tone="warning">Paused</Badge>)).toContain('class="k-badge k-badge--warning"');
    expect(html(<Badge tone="danger">Failed</Badge>)).toContain('class="k-badge k-badge--danger"');
    expect(html(<Badge>Waiting</Badge>)).toContain('class="k-badge"><span class="k-dot"');
  });

  it('IconButton is a labelled quiet icon-only kit button', () => {
    const fn = vi.fn();
    render(<IconButton icon={<i />} label="Delete" aria-haspopup="menu" aria-expanded={false} data-testid="d" className="nodrag" onClick={fn} />);
    const b = screen.getByRole('button', { name: 'Delete' });
    expect(b.getAttribute('data-variant')).toBe('quiet');
    expect(b.hasAttribute('data-icon-only')).toBe(true);
    expect(b.getAttribute('aria-haspopup')).toBe('menu');
    expect(b.getAttribute('aria-expanded')).toBe('false');
    expect(b.getAttribute('data-testid')).toBe('d');
    expect(b.className).toContain('nodrag');
    fireEvent.click(b);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('Input and TextArea render kit fields that forward props and call onChange with an event', () => {
    const onChange = vi.fn();
    const { rerender } = render(<Input aria-label="Name" id="n" data-x="1" maxLength={9} onChange={(e) => onChange(e.target.value)} />);
    const box = screen.getByRole('textbox', { name: 'Name' });
    expect(box.id).toBe('n');
    expect(box.getAttribute('data-x')).toBe('1');
    expect(box.getAttribute('maxlength')).toBe('9');
    expect(box.className).toContain('react-aria-Input');
    fireEvent.change(box, { target: { value: 'abc' } });
    expect(onChange).toHaveBeenCalledWith('abc');
    rerender(<Input aria-label="Name" disabled />);
    expect((screen.getByRole('textbox', { name: 'Name' }) as HTMLInputElement).disabled).toBe(true);
    rerender(<TextArea size="lg" rows={3} aria-label="Script" onChange={(e) => onChange(e.target.value)} />);
    const area = screen.getByRole('textbox', { name: 'Script' });
    expect(area.tagName).toBe('TEXTAREA');
    expect(area.getAttribute('rows')).toBe('3');
    expect(area.className).toContain('react-aria-TextArea');
    fireEvent.change(area, { target: { value: 'int. day' } });
    expect(onChange).toHaveBeenCalledWith('int. day');
  });

  it('EmptyState, NavRow and SectionHeader use k-empty, k-nav and k-overline', () => {
    expect(html(<EmptyState icon={<i />} title="No takes yet" subtitle="Generate a draft." />)).toBe(
      '<div class="k-empty"><div class="k-empty__icon"><i></i></div><h2 class="k-empty__title">No takes yet</h2><p class="k-empty__text">Generate a draft.</p></div>',
    );
    render(<NavRow selected icon={<i />}>Home</NavRow>);
    const row = screen.getByRole('button', { name: 'Home' });
    expect(row.getAttribute('aria-current')).toBe('page');
    expect(row.getAttribute('data-variant')).toBe('quiet');
    expect(html(<SectionHeader>Prompt</SectionHeader>)).toBe('<h3 class="k-overline">Prompt</h3>');
  });

  it('icons use stroke 1.75', () => {
    expect(ICON).toEqual({ size: 16, strokeWidth: 1.75 });
  });
});

describe('Tooltip placement (DL-87)', () => {
  it('top adds the top class, the default does not', () => {
    const top = html(<Tooltip text="Tidy up" placement="top"><button type="button">x</button></Tooltip>);
    const dflt = html(<Tooltip text="Tidy up"><button type="button">x</button></Tooltip>);
    expect(top).toMatch(/class="k-tooltip [^"]*top/);
    expect(dflt).not.toMatch(/class="k-tooltip [^"]*top/);
  });
});

describe('Tooltip wrapper style and describedby', () => {
  it('without style or child aria-describedby the markup is unchanged', () => {
    const out = html(<Tooltip text="T"><button type="button">x</button></Tooltip>);
    expect(out).not.toContain('style="');
    expect(out).toMatch(/<button type="button" aria-describedby="[^"]+">x<\/button>/);
  });
  it('appends its id to an existing aria-describedby', () => {
    const out = html(<Tooltip text="T"><button type="button" aria-describedby="x">y</button></Tooltip>);
    expect(out).toMatch(/aria-describedby="x [^" ]+"/);
  });
  it('puts style on the wrapper span', () => {
    const out = html(<Tooltip text="T" style={{ flex: 1 }}><button type="button">x</button></Tooltip>);
    expect(out).toMatch(/<span[^>]*style="flex:1"/);
  });
});
