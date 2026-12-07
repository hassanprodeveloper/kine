// @vitest-environment jsdom
// U0-T03: Button variants, sizes and disabled state, found by role and name.
import { cleanup, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { Button } from './index';

afterEach(cleanup);

describe('Button', () => {
  for (const variant of ['primary', 'secondary', 'quiet', 'danger'] as const) {
    for (const size of ['sm', 'md'] as const) {
      it(`renders ${variant} ${size}`, () => {
        render(<Button variant={variant} size={size}>Go</Button>);
        const b = screen.getByRole('button', { name: 'Go' });
        expect(b.getAttribute('data-variant')).toBe(variant);
        expect(b.getAttribute('data-size')).toBe(size);
      });
    }
  }

  it('defaults to secondary md', () => {
    render(<Button>Plain</Button>);
    const b = screen.getByRole('button', { name: 'Plain' });
    expect(b.getAttribute('data-variant')).toBe('secondary');
    expect(b.getAttribute('data-size')).toBe('md');
  });

  // jest-dom is not a dependency, so toBeDisabled() is unavailable: assert the disabled property.
  it('disables', () => {
    render(<Button isDisabled>Off</Button>);
    expect((screen.getByRole('button', { name: 'Off' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('appends a string className after react-aria-Button', () => {
    render(<Button className="nodrag">Go</Button>);
    expect(screen.getByRole('button', { name: 'Go' }).className).toBe('react-aria-Button nodrag');
  });

  it('forwards title to the DOM button', () => {
    render(<Button title="Why not">Go</Button>);
    expect(screen.getByRole('button', { name: 'Go' }).getAttribute('title')).toBe('Why not');
  });

  it('forwards aria-busy to the DOM button', () => {
    render(<Button aria-busy>Go</Button>);
    expect(screen.getByRole('button', { name: 'Go' }).getAttribute('aria-busy')).toBe('true');
  });

  it('forwards title and aria-busy in server markup', () => {
    const html = renderToStaticMarkup(<Button title="Why" aria-busy>Go</Button>);
    expect(html).toContain('title="Why"');
    expect(html).toContain('aria-busy="true"');
  });
});
