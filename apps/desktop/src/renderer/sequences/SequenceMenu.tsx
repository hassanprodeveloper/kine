// Sequence menu (DL-106 (3); not drawn, composed from the drawn `k-menu`, `k-input`, `k-btn`): a trigger opening a `k-menu`.
// On a scene: Split here (starts a sequence at this scene, asks for a title) and Move to… (lists the other sequences).
// On a sequence heading: Rename, Act label, Summary (each asks for text) and Merge into previous. Esc and an outside click close it (V13-T12).
import { useRef, useState } from 'react';
import { Icon } from '../shell/icons';
import { IconButton } from '../ui';
import { useDismiss } from '../ui/useDismiss';

export interface SequenceRef {
  id: string;
  title: string;
  actLabel: string | null;
  summary: string;
}

export type MenuTarget =
  | { kind: 'scene'; sceneId: string; sequenceId: string; sequences: readonly SequenceRef[] }
  | { kind: 'sequence'; sequence: SequenceRef; first: boolean };

export type SequenceAction =
  | { kind: 'split'; sceneId: string; title: string }
  | { kind: 'rename'; sequenceId: string; title: string }
  | { kind: 'actLabel'; sequenceId: string; actLabel: string }
  | { kind: 'summary'; sequenceId: string; summary: string }
  | { kind: 'merge'; sequenceId: string }
  | { kind: 'move'; sceneId: string; sequenceId: string };

export interface SequenceCommand {
  type: 'sequence.split' | 'sequence.update' | 'sequence.merge' | 'sequence.moveScene';
  payload: Record<string, unknown>;
}

/** The engine command (V5-T10) an action sends. An empty act label clears it (`null`). */
export function sequenceCommand(a: SequenceAction): SequenceCommand {
  switch (a.kind) {
    case 'split':
      return { type: 'sequence.split', payload: { sceneId: a.sceneId, title: a.title } };
    case 'rename':
      return { type: 'sequence.update', payload: { sequenceId: a.sequenceId, title: a.title } };
    case 'actLabel':
      return { type: 'sequence.update', payload: { sequenceId: a.sequenceId, actLabel: a.actLabel === '' ? null : a.actLabel } };
    case 'summary':
      return { type: 'sequence.update', payload: { sequenceId: a.sequenceId, summary: a.summary } };
    case 'merge':
      return { type: 'sequence.merge', payload: { sequenceId: a.sequenceId } };
    case 'move':
      return { type: 'sequence.moveScene', payload: { sceneId: a.sceneId, sequenceId: a.sequenceId } };
  }
}

type Step = 'menu' | 'move' | 'split' | 'rename' | 'actLabel' | 'summary';
export interface MenuItem {
  step: Exclude<Step, 'menu'> | 'merge';
  label: string;
  disabled?: boolean;
}

export function menuItems(t: MenuTarget): MenuItem[] {
  if (t.kind === 'scene') return [{ step: 'split', label: 'Split here' }, { step: 'move', label: 'Move to…', disabled: t.sequences.filter((s) => s.id !== t.sequenceId).length === 0 }];
  return [
    { step: 'rename', label: 'Rename' },
    { step: 'actLabel', label: 'Act label' },
    { step: 'summary', label: 'Summary' },
    { step: 'merge', label: 'Merge into previous', disabled: t.first },
  ];
}

const FIELD: Record<'split' | 'rename' | 'actLabel' | 'summary', { label: string; initial(t: MenuTarget): string }> = {
  split: { label: 'Sequence title', initial: () => '' },
  rename: { label: 'Sequence title', initial: (t) => (t.kind === 'sequence' ? t.sequence.title : '') },
  actLabel: { label: 'Act label', initial: (t) => (t.kind === 'sequence' ? (t.sequence.actLabel ?? '') : '') },
  summary: { label: 'Summary', initial: (t) => (t.kind === 'sequence' ? t.sequence.summary : '') },
};

/** The action a text step saves, or null while the value is not allowed (a title must not be empty). */
export function textAction(step: 'split' | 'rename' | 'actLabel' | 'summary', t: MenuTarget, raw: string): SequenceAction | null {
  const value = raw.trim();
  if ((step === 'split' || step === 'rename') && value === '') return null;
  if (step === 'split') return t.kind === 'scene' ? { kind: 'split', sceneId: t.sceneId, title: value } : null;
  if (t.kind !== 'sequence') return null;
  if (step === 'rename') return { kind: 'rename', sequenceId: t.sequence.id, title: value };
  if (step === 'actLabel') return { kind: 'actLabel', sequenceId: t.sequence.id, actLabel: value };
  return { kind: 'summary', sequenceId: t.sequence.id, summary: raw };
}

export interface SequenceMenuProps {
  target: MenuTarget;
  onAction(a: SequenceAction): void;
  /** Start open (markup tests). */
  initialOpen?: boolean;
  initialStep?: Step;
}

export function SequenceMenu({ target, onAction, initialOpen = false, initialStep = 'menu' }: SequenceMenuProps) {
  const [open, setOpen] = useState(initialOpen);
  const [step, setStep] = useState<Step>(initialStep);
  const [text, setText] = useState('');
  const root = useRef<HTMLDivElement>(null);
  useDismiss(root, open, () => setOpen(false));

  const close = (): void => {
    setOpen(false);
    setStep('menu');
  };
  const send = (a: SequenceAction | null): void => {
    if (a === null) return;
    close();
    onAction(a);
  };
  const go = (item: MenuItem): void => {
    if (item.step === 'merge') return send(target.kind === 'sequence' ? { kind: 'merge', sequenceId: target.sequence.id } : null);
    if (item.step === 'move') return setStep('move');
    setText(FIELD[item.step].initial(target));
    setStep(item.step);
  };

  const label = target.kind === 'scene' ? 'Scene sequence menu' : 'Sequence menu';
  return (
    <div ref={root} className="nodrag" style={{ position: 'relative', display: 'inline-block' }} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <IconButton label={label} aria-haspopup="menu" aria-expanded={open} icon={<Icon name="chevd" size={16} />} onClick={() => (open ? close() : setOpen(true))} />
      {open ? (
        <div className="k-menu" role="menu" aria-label={label} style={{ position: 'absolute', top: '100%', right: 0, zIndex: 10 }}>
          {step === 'menu'
            ? menuItems(target).map((i) => (
                <button key={i.step} type="button" className="k-menu__item" role="menuitem" disabled={i.disabled === true} onClick={() => go(i)}>
                  <span>{i.label}</span>
                </button>
              ))
            : null}
          {step === 'move' && target.kind === 'scene'
            ? target.sequences
                .filter((s) => s.id !== target.sequenceId)
                .map((s) => (
                  <button key={s.id} type="button" className="k-menu__item" role="menuitem" onClick={() => send({ kind: 'move', sceneId: target.sceneId, sequenceId: s.id })}>
                    <span>{s.title === '' ? 'Untitled' : s.title}</span>
                  </button>
                ))
            : null}
          {step !== 'menu' && step !== 'move' ? (
            <form
              className="k-section"
              onSubmit={(e) => {
                e.preventDefault();
                send(textAction(step, target, text));
              }}
            >
              <input className="k-input" aria-label={FIELD[step].label} placeholder={FIELD[step].label} value={text} autoFocus onChange={(e) => setText(e.target.value)} />
              <button type="submit" className="k-btn k-btn--primary k-btn--sm" disabled={textAction(step, target, text) === null}>
                Save
              </button>
            </form>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
