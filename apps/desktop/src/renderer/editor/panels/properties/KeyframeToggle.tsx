// Keyframe toggle (E7-T04b, A-E7-9, A-E7-10): a kit icon ToggleButton "Keyframe <Field>" beside an animatable field. Pressed while a key sits at the playhead frame, disabled while the playhead is outside the element.
// After opencut-classic (pinned cf5e79e9) apps/web/src/components/editor/panels/properties/components/keyframe-toggle.tsx: the same press rule over the Kine commands and kit controls.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { Diamond } from 'lucide-react';
import { snapToFrame, type EditorElement } from '@kine/schema';
import { ICON } from '../../../ui/icon';
import { ToggleButton } from '../../../ui/kit';
import { toggleKeyframe } from '../../animation/commands';
import { getKeyframeAtTime } from '../../animation/keyframe-query';
import { resolveAnimated, type AnimatableElement } from '../../animation/resolve';
import { useEditor } from '../../store/context';

/** The playhead inside `element`: ticks from its start, frame-snapped; `inside` is false when the playhead is outside it. */
export function useLocalTime(element: EditorElement): { local: number; inside: boolean } {
  const currentTime = useEditor((s) => s.currentTime);
  const fps = useEditor((s) => s.fps);
  const raw = currentTime - element.startTime;
  const inside = raw >= 0 && raw < element.duration;
  return { local: inside ? snapToFrame(raw, fps) : Math.min(element.duration, Math.max(0, raw)), inside };
}

/** The element's values at the playhead (the channel's value where it has one). */
export function useResolved(element: EditorElement) {
  const { local } = useLocalTime(element);
  return resolveAnimated(element as unknown as AnimatableElement, local);
}

export function KeyframeToggle({ element, paths, label }: { element: EditorElement; paths: string | readonly string[]; label: string }) {
  const execute = useEditor((s) => s.execute);
  const { local, inside } = useLocalTime(element);
  const list = typeof paths === 'string' ? [paths] : paths;
  const animations = (element as unknown as AnimatableElement).animations;
  const pressed = inside && list.some((p) => getKeyframeAtTime(animations, p, local) !== undefined);
  return (
    <ToggleButton aria-label={`Keyframe ${label}`} variant="quiet" data-icon-only="" isSelected={pressed} isDisabled={!inside} onChange={() => execute(toggleKeyframe(element.id, list, local))}>
      <Diamond size={ICON.size} strokeWidth={ICON.strokeWidth} fill={pressed ? 'currentColor' : 'none'} aria-hidden />
    </ToggleButton>
  );
}
