import { afterEach, describe, expect, it, vi } from 'vitest';
import { kineStore } from '../../store';
import { focusNode, registerNodeFocuser } from './focus';

describe('focusNode (W3, C5)', () => {
  afterEach(() => kineStore.setState((s) => ({ ui: { ...s.ui, selection: null, rightPanel: null } })));

  it('selects the node in the store and asks the canvas to pan to it', () => {
    const pan = vi.fn();
    const off = registerNodeFocuser(pan);
    focusNode('n9');
    expect(kineStore.getState().ui.selection).toEqual({ kind: 'node', id: 'n9' });
    expect(pan).toHaveBeenCalledWith('n9');
    off();
  });

  it('after the canvas unregisters it only selects', () => {
    const pan = vi.fn();
    registerNodeFocuser(pan)();
    focusNode('n9');
    expect(pan).not.toHaveBeenCalled();
    expect(kineStore.getState().ui.selection).toEqual({ kind: 'node', id: 'n9' });
  });
});
