import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createKineStore, openDestination } from '../store';
import { TitleBar } from './TitleBar';

const noop = (): void => undefined;
const bar = (kind: 'home' | 'providers', label: string): string =>
  renderToStaticMarkup(<TitleBar cellWidth={280} tabs={[{ id: kind, label, kind }]} activeId={kind} onSelect={noop} onClose={noop} />);

describe('first tab labels the destination (G6, rule 7)', () => {
  it('Home is labelled Home and not closable', () => {
    const h = bar('home', 'Home');
    expect(h).toContain('k-tab__label">Home<');
    expect(h).not.toContain('aria-label="Close');
  });
  it('Providers is labelled Providers and not closable', () => {
    const h = bar('providers', 'Providers');
    expect(h).toContain('k-tab__label">Providers<');
    expect(h).not.toContain('aria-label="Close');
  });
  it('openDestination switches the screen and drops the open project', () => {
    const s = createKineStore();
    s.setState((x) => ({ ui: { ...x.ui, screen: 'project', projectId: 'p1' } }));
    openDestination('providers', s);
    expect(s.getState().ui).toMatchObject({ screen: 'providers', projectId: null });
    openDestination('home', s);
    expect(s.getState().ui.screen).toBe('home');
  });
});

describe('title bar (DL-77)', () => {
  it('has no Share button', () => {
    expect(bar('home', 'Home')).not.toContain('Share');
  });
});
