import { describe, expect, it } from 'vitest';
import { createKineStore, select, setView } from '../store';

describe('setView (DL-134, A-E0-9)', () => {
  const seeded = () => {
    const store = createKineStore();
    select({ kind: 'node', id: 'n1' }, store);
    store.setState((s) => ({ ui: { ...s.ui, scriptPanel: { nodeId: 'n1', versionId: null, mode: 'view' } } }));
    return store;
  };

  it('editor sets the view and clears selection, rightPanel, elementSubjectId and scriptPanel', () => {
    const store = seeded();
    setView('editor', store);
    const ui = store.getState().ui;
    expect(ui.view).toBe('editor');
    expect([ui.selection, ui.rightPanel, ui.elementSubjectId, ui.scriptPanel]).toEqual([null, null, null, null]);
  });

  it('canvas leaves the selection alone', () => {
    const store = seeded();
    setView('canvas', store);
    expect(store.getState().ui.view).toBe('canvas');
    expect(store.getState().ui.selection).toEqual({ kind: 'node', id: 'n1' });
  });
});
