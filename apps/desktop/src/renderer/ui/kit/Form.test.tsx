// @vitest-environment jsdom
// U10-T06: FormMessage role, class and tone.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Form, FormMessage } from './index';

afterEach(cleanup);

describe('FormMessage', () => {
  it('is an alert with the kit class by default', () => {
    render(<FormMessage>Bad</FormMessage>);
    const m = screen.getByRole('alert');
    expect(m.className).toContain('react-aria-FormMessage');
  });
  it('has no role for tone help', () => {
    render(<FormMessage tone="help">Hint</FormMessage>);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('Hint').className).toContain('react-aria-FormMessage');
  });
  it('lets an explicit role win', () => {
    render(<FormMessage role="status">Saved</FormMessage>);
    expect(screen.getByRole('status')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });
  it('renders inside a Form (the :not rule is checked in the live page, see the report)', () => {
    render(<Form><FormMessage>Bad</FormMessage></Form>);
    expect(screen.getByRole('alert').className).toContain('react-aria-FormMessage');
  });
});
