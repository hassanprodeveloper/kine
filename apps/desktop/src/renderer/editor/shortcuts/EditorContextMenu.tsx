// Editor context menus (E3-T05, A-E3-15, 17 C23/C27): a kit Menu in a kit Popover anchored at the pointer (no drawn reference), as `PaneMenuView`
// (`R/canvas/RootCanvas.tsx`). Four menus: Clip, Track, Marker, Timeline. Items show their keys as kit Keyboard and are disabled when they do not apply.
import { useRef, type ReactNode } from 'react';
import { Keyboard, Menu, MenuItem, MenuSection, Popover, Separator, Text } from '../../ui/kit';
import { useEditor, useEditorStore } from '../store/context';
import { allElements } from '../store/selectors';
import { extractAudioCommand, recoverAudioCommand } from '../audio/extract';
import { deleteKeyframes, setInterpolation } from '../animation/commands';
import { getElementKeyframes } from '../animation/keyframe-query';
import type { AnimatableElement } from '../animation/resolve';
import { removeMarkerCommand } from '../timeline/ops/markers';
import { ACTION_LABELS, capsText, type EditorAction } from './keymap';
import { runEditorAction } from './useEditorKeys';

export type ContextMenuTarget = { kind: 'clip' } | { kind: 'track'; trackId: string } | { kind: 'marker'; markerId: string } | { kind: 'lane' } | { kind: 'keyframe'; elementId: string; time: number };

export interface ContextMenuState {
  /** Where the menu opens (the pointer, or the focused element's top-left). */
  x: number;
  y: number;
  target: ContextMenuTarget;
  /** Gets the focus back when the menu closes without an action that moves it. */
  restore: HTMLElement | null;
}

const LABELS: Record<ContextMenuTarget['kind'], string> = { clip: 'Clip menu', track: 'Track menu', marker: 'Marker menu', lane: 'Timeline menu', keyframe: 'Keyframe menu' };

export function EditorContextMenu({ menu, onClose }: { menu: ContextMenuState; onClose(): void }) {
  const anchor = useRef<HTMLDivElement>(null);
  const store = useEditorStore();
  const project = useEditor((s) => s.project);
  const selectedIds = useEditor((s) => s.selectedIds);
  const selectedKeyframes = useEditor((s) => s.selectedKeyframes);
  const snapping = useEditor((s) => s.snapping);
  const ripple = useEditor((s) => s.ripple);
  const canUndo = useEditor((s) => s.canUndo);
  const canRedo = useEditor((s) => s.canRedo);
  const elements = allElements(project);
  // Placeholders are locked (A-E3-3): with only slots selected the edit items do not apply.
  const canEdit = selectedIds.some((id) => elements.some((el) => el.id === id && el.type !== 'placeholder'));
  const close = () => {
    onClose();
    const el = menu.restore;
    if (el !== null) requestAnimationFrame(() => el.isConnected && el.focus());
  };
  const s = () => store.getState();
  const done = (fn: () => void) => () => {
    fn();
    close();
  };
  const act = (action: EditorAction) => done(() => void runEditorAction(store, action));
  const item = (action: EditorAction, disabled = false, label: string = ACTION_LABELS[action]): ReactNode => (
    <MenuItem key={action} id={action} textValue={label} isDisabled={disabled} onAction={act(action)}>
      <Text slot="label">{label}</Text>
      <Keyboard>{capsText(action)}</Keyboard>
    </MenuItem>
  );
  const plain = (id: string, label: string, run: () => void, disabled = false): ReactNode => (
    <MenuItem key={id} id={id} textValue={label} isDisabled={disabled} onAction={done(run)}>
      <Text slot="label">{label}</Text>
    </MenuItem>
  );

  const t = menu.target;
  let body: ReactNode;
  if (t.kind === 'clip') {
    // Extract / Recover audio (A-E5-4): offered when the first selected clip is a video or a slot; one clip at a time, never a placeholder.
    const first = elements.find((el) => el.id === selectedIds[0]);
    const extractItem = first === undefined || (first.type !== 'video' && first.type !== 'placeholder') ? [] : [
      plain('extract-audio', first.type === 'video' && first.sourceAudio === false ? 'Recover audio' : 'Extract audio', () => {
        if (first.type === 'video') s().execute(first.sourceAudio === false ? recoverAudioCommand(first.id) : extractAudioCommand(first.id));
      }, first.type !== 'video' || selectedIds.length > 1),
    ];
    body = [item('split', !canEdit), item('split-left', !canEdit), item('split-right', !canEdit), item('delete-selected', !canEdit), ...extractItem, item('select-all'), item('toggle-marker', false, 'Toggle marker at playhead')];
  } else if (t.kind === 'track') {
    const track = [project.tracks.main, ...project.tracks.overlay, ...project.tracks.audio].find((x) => x.id === t.trackId);
    const removable = track !== undefined && track !== project.tracks.main;
    body = track === undefined ? null : [
      plain('mute', track.muted ? 'Unmute' : 'Mute', () => s().toggleTrackMute(track.id)),
      plain('hide', track.hidden ? 'Show' : 'Hide', () => s().toggleTrackHidden(track.id)),
      ...(removable ? [plain('remove', 'Remove track', () => { s().removeTrack(track.id); s().timeline?.refocus(); })] : []),
      plain('add-overlay', 'Add overlay track', () => s().addTrack('overlay')),
      plain('add-audio', 'Add audio track', () => s().addTrack('audio'))
    ];
  } else if (t.kind === 'keyframe') {
    // The refs are the selected keys, or the keys on the pressed frame when none of them is selected (A-E7-10).
    const el = elements.find((x) => x.id === t.elementId) as AnimatableElement | undefined;
    const onFrame = getElementKeyframes(el?.animations).filter((k) => k.time === t.time).map((k) => ({ elementId: t.elementId, path: k.propertyPath, keyId: k.id }));
    const chosen = selectedKeyframes.filter((r) => onFrame.some((f) => f.keyId === r.keyId));
    const refs = chosen.length > 0 ? selectedKeyframes : onFrame;
    body = [
      plain('linear', 'Linear', () => s().execute(setInterpolation(refs, 'linear'))),
      plain('hold', 'Hold', () => s().execute(setInterpolation(refs, 'hold'))),
      plain('bezier', 'Bezier', () => s().execute(setInterpolation(refs, 'bezier'))),
      plain('delete', 'Delete keyframe', () => { s().selectKeyframes([]); s().execute(deleteKeyframes(refs)); }),
    ];
  } else if (t.kind === 'marker') {
    const marker = project.markers.find((m) => m.id === t.markerId);
    body = marker === undefined ? null : [
      plain('goto', 'Go to marker', () => s().seek(marker.time)),
      plain('remove', 'Remove marker', () => { s().execute(removeMarkerCommand(marker.id)); s().timeline?.refocus(); })
    ];
  } else {
    body = (
      <>
        <MenuSection>
          {item('toggle-marker', false, 'Toggle marker at playhead')}
          {item('select-all')}
        </MenuSection>
        <Separator />
        <MenuSection selectionMode="multiple" selectedKeys={[...(snapping ? ['snapping'] : []), ...(ripple ? ['ripple'] : [])]}>
          <MenuItem id="snapping" textValue="Snapping" onAction={done(() => s().setSnapping(!snapping))}>
            <Text slot="label">Snapping</Text>
            <Keyboard>{capsText('toggle-snapping')}</Keyboard>
          </MenuItem>
          <MenuItem id="ripple" textValue="Ripple" onAction={done(() => s().setRipple(!ripple))}>
            <Text slot="label">Ripple</Text>
            <Keyboard>{capsText('toggle-ripple')}</Keyboard>
          </MenuItem>
        </MenuSection>
        <Separator />
        <MenuSection>
          {item('undo', !canUndo)}
          {item('redo', !canRedo)}
        </MenuSection>
      </>
    );
  }

  return (
    <>
      <div ref={anchor} aria-hidden="true" style={{ position: 'fixed', left: menu.x, top: menu.y, width: 0, height: 0, pointerEvents: 'none' }} />
      <Popover triggerRef={anchor} placement="bottom start" isOpen hideArrow onOpenChange={(open) => (open ? undefined : close())}>
        <Menu aria-label={LABELS[t.kind]} autoFocus="first">{body}</Menu>
      </Popover>
    </>
  );
}
