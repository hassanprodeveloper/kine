// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EngineStopped } from './EngineStopped';

afterEach(cleanup);

describe('EngineStopped (V15-T07)', () => {
  it('renders the title, body and Restart Kine', () => {
    const html = renderToStaticMarkup(<EngineStopped onRestart={() => undefined} />);
    expect(html).toContain('Engine stopped');
    expect(html).toContain('was not restarted');
    expect(html).toContain('Restart Kine');
  });
  it('Restart Kine calls the relaunch callback', () => {
    const onRestart = vi.fn();
    render(<EngineStopped onRestart={onRestart} />);
    const btn = screen.getByRole('button', { name: 'Restart Kine' });
    expect(document.activeElement).toBe(btn);
    fireEvent.click(btn);
    expect(onRestart).toHaveBeenCalledOnce();
  });
});
