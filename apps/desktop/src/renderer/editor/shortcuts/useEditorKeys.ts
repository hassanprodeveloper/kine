// One key dispatcher for the editor (E3-T05, A-E1-8, A-E3-12): maps a keydown to an action with `actionForEditorKey` and runs the store action.
// It is a single `keydown` listener on the document that acts when focus is in the editor region or nowhere (body), so the preview keys work before
// anything is focused. Menus, dialogs and popovers render in portals outside the region and are ignored.
import { ticksPerFrame } from '@kine/schema';
import { useEffect } from 'react';
import { toggleElementKeyframes } from '../animation/commands';
import { nudgeCommand } from '../timeline/ops/move';
import type { EditorStore } from '../store/editor-store';
import { clipCount, projectDuration } from '../store/selectors';
import { actionForEditorKey, type EditorAction } from './keymap';

/** Targets whose own keys win over the plain editor keys (sliders, toolbars, comboboxes, dialogs and text). */
const OWN_KEYS = ['textarea', '[contenteditable="true"]', '[role="textbox"]', '[role="slider"]', '[role="toolbar"]', '[role=dialog]', '[role="combobox"]', '[role="menu"]'].join(', ');
const MODIFIER_ACTIONS = new Set<EditorAction>(['select-all', 'undo', 'redo']);

/** Runs `action` against the store. Returns false when it does not apply (nothing happens and the key stays the browser's). */
export function runEditorAction(store: EditorStore, action: EditorAction): boolean {
  const s = store.getState();
  const empty = clipCount(s.project) === 0;
  const frame = ticksPerFrame(s.fps);
  switch (action) {
    case 'toggle-play': if (empty) return false; s.setPlaying(!s.playing); return true;
    case 'frame-step-forward': if (empty) return false; s.seek(s.currentTime + frame); return true;
    case 'frame-step-backward': if (empty) return false; s.seek(s.currentTime - frame); return true;
    case 'goto-start': if (empty) return false; s.seek(0); return true;
    case 'goto-end': if (empty) return false; s.seek(projectDuration(s.project)); return true;
    case 'zoom-in': case 'zoom-out': case 'zoom-fit': {
      if (s.timeline === null) return false;
      (action === 'zoom-in' ? s.timeline.zoomIn : action === 'zoom-out' ? s.timeline.zoomOut : s.timeline.zoomFit)();
      return true;
    }
    case 'split': s.split('both'); return true;
    // Upstream names the side that goes: Q removes the left part (keeps the right), W removes the right part.
    case 'split-left': s.split('right'); return true;
    case 'split-right': s.split('left'); return true;
    case 'delete-selected': s.deleteSelected(); s.timeline?.refocus(); return true;
    case 'select-all': s.selectAll(); return true;
    case 'deselect-all': s.select(null); return true;
    case 'toggle-snapping': s.setSnapping(!s.snapping); return true;
    case 'toggle-ripple': s.setRipple(!s.ripple); return true;
    case 'toggle-marker': s.toggleMarkerAtPlayhead(); return true;
    case 'toggle-keyframe': {
      // Kine addition (A-E3-12): every animated path of the primary selection at the playhead; nothing animated, nothing happens.
      if (s.selectedId === null) return false;
      s.execute(toggleElementKeyframes(s.selectedId));
      return true;
    }
    case 'nudge-left': case 'nudge-right': case 'nudge-left-10': case 'nudge-right-10': {
      if (s.selectedIds.length === 0) return false;
      s.execute(nudgeCommand({ ids: s.selectedIds, frames: (action.startsWith('nudge-left') ? -1 : 1) * (action.endsWith('-10') ? 10 : 1) }));
      return true;
    }
    case 'undo': if (s.canUndo) s.undo(); return true;
    case 'redo': if (s.canRedo) s.redo(); return true;
  }
}

/** Whether a keydown aimed at `target` is the editor's (in the region or on the body). */
function inEditor(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return true;
  return target === document.body || target.closest('[data-testid="editor-screen"]') !== null;
}

export function useEditorKeys(store: EditorStore): void {
  useEffect(() => {
    // Escape runs in the capture phase, as the screen's own handler did: a list that handles Escape stops it from bubbling (E1-T05).
    const onKey = (e: KeyboardEvent) => {
      if (!inEditor(e.target)) return;
      const action = actionForEditorKey(e);
      if (action === null || (e.eventPhase === Event.CAPTURING_PHASE) !== (action === 'deselect-all')) return;
      const target = e.target instanceof Element ? e.target : null;
      if (!MODIFIER_ACTIONS.has(action) && action !== 'deselect-all') {
        // The plain keys yield to a control that took the key (a clip's Space, a slider) and to the trim handle's ←/→ (E3-T03b).
        if (e.defaultPrevented || target?.closest(OWN_KEYS) != null || target instanceof HTMLInputElement || target instanceof HTMLSelectElement) return;
        if ((action === 'frame-step-forward' || action === 'frame-step-backward') && target?.closest('[role="separator"]') != null) return;
      }
      if (runEditorAction(store, action)) e.preventDefault();
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [store]);
}
