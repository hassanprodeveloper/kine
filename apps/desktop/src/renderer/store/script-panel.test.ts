import { describe, expect, it } from 'vitest';
import { closeScriptPanel, createKineStore, openProject, openScriptPanel, select, setScriptPanelVersion } from './index';

describe('Script panel store (DL-133)', () => {
  it('openScriptPanel selects the node and opens the script panel in view mode', () => {
    const store = createKineStore();
    openScriptPanel('n1', undefined, store);
    const ui = store.getState().ui;
    expect(ui.rightPanel).toBe('script');
    expect(ui.selection).toEqual({ kind: 'node', id: 'n1' });
    expect(ui.scriptPanel).toEqual({ nodeId: 'n1', versionId: null, mode: 'view' });
    expect(ui.elementSubjectId).toBeNull();
  });
  it('closeScriptPanel clears selection, panel and state', () => {
    const store = createKineStore();
    openScriptPanel('n1', { versionId: 'v', mode: 'edit' }, store);
    closeScriptPanel(store);
    const ui = store.getState().ui;
    expect([ui.rightPanel, ui.selection, ui.scriptPanel]).toEqual([null, null, null]);
  });
  it('select() and openProject clear scriptPanel; the version can be set', () => {
    const store = createKineStore();
    openScriptPanel('n1', undefined, store);
    setScriptPanelVersion('v2', store);
    expect(store.getState().ui.scriptPanel?.versionId).toBe('v2');
    select({ kind: 'scene', id: 's1' }, store);
    expect(store.getState().ui.scriptPanel).toBeNull();
    openScriptPanel('n1', undefined, store);
    openProject('p', store);
    expect(store.getState().ui.scriptPanel).toBeNull();
  });
});
