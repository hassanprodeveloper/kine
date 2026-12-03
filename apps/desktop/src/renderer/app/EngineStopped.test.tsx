import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { EngineStopped } from './EngineStopped';

describe('EngineStopped (V15-T07)', () => {
  it('renders the title, body and Restart Kine', () => {
    const html = renderToStaticMarkup(<EngineStopped onRestart={() => undefined} />);
    expect(html).toContain('Engine stopped');
    expect(html).toContain('was not restarted');
    expect(html).toContain('Restart Kine');
  });
  it('Restart Kine calls the relaunch callback', () => {
    const onRestart = vi.fn();
    const el = EngineStopped({ onRestart });
    const btn = (el.props.children as Array<{ props: { 'data-action'?: string; onClick?(): void } }>).find((c) => c.props['data-action'] === 'restart-kine');
    btn?.props.onClick?.();
    expect(onRestart).toHaveBeenCalledOnce();
  });
});
