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
  it('renders inside a Form and the boxed alert rule excludes it', () => {
    render(<Form><FormMessage>Bad</FormMessage></Form>);
    expect(screen.getByRole('alert').className).toContain('react-aria-FormMessage');
    // vitest serves empty CSS text for css imports, so the stylesheet is read from disk (test-only).
    const proc = (globalThis as unknown as { process: { getBuiltinModule(id: string): { readFileSync(p: string, e: string): string } } }).process;
    const fs = proc.getBuiltinModule('node:fs');
    const css = fs.readFileSync('src/renderer/ui/kit/Form.css', 'utf8');
    expect(css).toContain(".react-aria-Form [role='alert']:not(.react-aria-FormMessage)");
  });
});
