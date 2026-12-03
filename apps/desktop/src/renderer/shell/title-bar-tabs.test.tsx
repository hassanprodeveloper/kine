import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { kineStore, openProject } from '../store';
import { TitleBar } from './TitleBar';

// Server rendering reads zustand's initial snapshot; read the live state instead.
vi.mock('../store', async (orig) => {
  const m = await orig<typeof import('../store')>();
  return { ...m, useKine: <R,>(sel: (s: import('../store').KineState) => R): R => sel(m.kineStore.getState()) };
});

const noop = (): void => undefined;

describe('title bar film tabs (V14-T14)', () => {
  it('draws Home first, then a closable tab per opened film', () => {
    openProject('a');
    openProject('b');
    const h = renderToStaticMarkup(<TitleBar cellWidth={240} tabs={[{ id: 'home', label: 'Home', kind: 'home' }]} activeId="b" onSelect={noop} onClose={noop} />);
    expect(h.indexOf('k-tab__label">Home<')).toBeLessThan(h.indexOf('k-tab__label">Film<'));
    expect(h.match(/aria-label="Close /g)).toHaveLength(2);
    expect(h.match(/aria-selected="true"/g)).toHaveLength(1);
    kineStore.setState((s) => ({ ui: { ...s.ui, openTabs: [] } }));
  });
});
