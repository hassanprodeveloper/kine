import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Tooltip } from './Tooltip';
import { Badge, Button, EmptyState, ICON, IconButton, Input, NavRow, SectionHeader, TextArea } from './index';

const html = (el: React.ReactElement): string => renderToStaticMarkup(el);

describe('ui primitives render the design system classes', () => {
  it('Button maps primary, secondary and ghost onto k-btn', () => {
    expect(html(<Button variant="primary">Go</Button>)).toBe('<button type="button" class="k-btn k-btn--primary">Go</button>');
    expect(html(<Button>Go</Button>)).toBe('<button type="button" class="k-btn k-btn--secondary">Go</button>');
    expect(html(<Button variant="ghost">Go</Button>)).toBe('<button type="button" class="k-btn">Go</button>');
  });

  it('Badge carries a dot beside its word, one modifier per tone', () => {
    expect(html(<Badge tone="accent">Generating</Badge>)).toBe('<span class="k-badge k-badge--brand"><span class="k-dot" aria-hidden="true"></span>Generating</span>');
    expect(html(<Badge tone="success">Ready</Badge>)).toContain('class="k-badge k-badge--success"');
    expect(html(<Badge tone="warning">Paused</Badge>)).toContain('class="k-badge k-badge--warning"');
    expect(html(<Badge tone="danger">Failed</Badge>)).toContain('class="k-badge k-badge--danger"');
    expect(html(<Badge>Waiting</Badge>)).toContain('class="k-badge"><span class="k-dot"');
  });

  it('IconButton is a labelled k-iconbtn', () => {
    expect(html(<IconButton icon={<i />} label="Delete" />)).toBe('<button type="button" class="k-iconbtn" aria-label="Delete"><i></i></button>');
  });

  it('Input and TextArea wrap the control in k-input; disabled adds k-input--disabled', () => {
    expect(html(<Input aria-label="Name" />)).toBe('<div class="k-input"><input aria-label="Name"/></div>');
    expect(html(<Input disabled />)).toBe('<div class="k-input k-input--disabled"><input disabled=""/></div>');
    expect(html(<TextArea size="lg" aria-label="Script" />)).toBe('<div class="k-input k-input--area"><textarea aria-label="Script"></textarea></div>');
  });

  it('EmptyState, NavRow and SectionHeader use k-empty, k-nav and k-overline', () => {
    expect(html(<EmptyState icon={<i />} title="No takes yet" subtitle="Generate a draft." />)).toBe(
      '<div class="k-empty"><div class="k-empty__icon"><i></i></div><h2 class="k-empty__title">No takes yet</h2><p class="k-empty__text">Generate a draft.</p></div>',
    );
    expect(html(<NavRow selected>Home</NavRow>)).toBe('<button type="button" class="k-nav k-nav--active" aria-current="page"><span class="k-nav__label">Home</span></button>');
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
