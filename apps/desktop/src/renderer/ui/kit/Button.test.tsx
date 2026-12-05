// @vitest-environment jsdom
// U0-T03: Button variants, sizes and disabled state, found by role and name.
import { cleanup, render, screen } from '@testing-library/react';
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
});
