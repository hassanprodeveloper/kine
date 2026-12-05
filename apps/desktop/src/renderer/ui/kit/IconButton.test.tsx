// @vitest-environment jsdom
// U0-T03: IconButton needs an aria-label (type-level) and renders the shared icon size.
import { cleanup, render, screen } from '@testing-library/react';
import { X } from 'lucide-react';
import { afterEach, describe, expect, it } from 'vitest';
import { ICON } from '../icon';
import { IconButton } from './index';

afterEach(cleanup);

describe('IconButton', () => {
  it('is found by aria-label, quiet by default, icon at ICON.size', () => {
    render(<IconButton icon={X} aria-label="Close" />);
    const b = screen.getByRole('button', { name: 'Close' });
    expect(b.getAttribute('data-variant')).toBe('quiet');
    expect(b.querySelector('svg')?.getAttribute('width')).toBe(String(ICON.size));
  });

  it('requires aria-label', () => {
    // @ts-expect-error aria-label is required
    const el = <IconButton icon={X} />;
    expect(el).toBeTruthy();
  });
});
