// Sequence menu (DL-106 (3); kit MenuTrigger + Menu, text steps in a kit Popover Dialog, A-U3-T04-2).
// On a scene: Split here (starts a sequence at this scene, asks for a title) and Move to… (lists the other sequences).
// On a sequence heading: Rename, Act label, Summary (each asks for text) and Merge into previous. Escape closes one layer and returns focus to the trigger.
import { useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button, Dialog, Form, Heading, IconButton, Menu, MenuItem, MenuTrigger, Popover, SubmenuTrigger, TextField } from '../ui/kit';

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

type TextStep = 'split' | 'rename' | 'actLabel' | 'summary';
const isText = (s: Step): s is TextStep => s !== 'menu' && s !== 'move';

export function SequenceMenu({ target, onAction, initialOpen = false, initialStep = 'menu' }: SequenceMenuProps) {
  const [step, setStep] = useState<Step>(initialStep);
  const [text, setText] = useState(() => (isText(initialStep) ? FIELD[initialStep].initial(target) : ''));
  const root = useRef<HTMLSpanElement>(null);

  const close = (): void => {
    setStep('menu');
    setTimeout(() => root.current?.querySelector('button')?.focus(), 0);
  };
  const send = (a: SequenceAction | null): void => {
    if (a === null) return;
    setStep('menu');
    onAction(a);
  };
  const items = menuItems(target);
  const others = target.kind === 'scene' ? target.sequences.filter((s) => s.id !== target.sequenceId) : [];
  const pick = (key: React.Key): void => {
    const item = items.find((i) => i.step === key);
    if (item === undefined) return;
    if (item.step === 'merge') return send(target.kind === 'sequence' ? { kind: 'merge', sequenceId: target.sequence.id } : null);
    if (item.step === 'move') return;
    setText(FIELD[item.step].initial(target));
    setStep(item.step);
  };

  const label = target.kind === 'scene' ? 'Scene sequence menu' : 'Sequence menu';
  const field = isText(step) ? FIELD[step] : null;
  const action = isText(step) ? textAction(step, target, text) : null;
  return (
    <span ref={root} className="nodrag" style={{ display: 'inline-block' }} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <MenuTrigger defaultOpen={initialOpen && !isText(initialStep)}>
        <IconButton aria-label={label} icon={ChevronDown} />
        <Menu aria-label={label} onAction={pick} disabledKeys={items.filter((i) => i.disabled === true).map((i) => i.step)}>
          {items.map((i) =>
            i.step === 'move' ? (
              <SubmenuTrigger key={i.step}>
                <MenuItem id={i.step}>{i.label}</MenuItem>
                <Menu aria-label={i.label} onAction={(k) => target.kind === 'scene' && send({ kind: 'move', sceneId: target.sceneId, sequenceId: String(k) })}>
                  {others.map((s) => (
                    <MenuItem key={s.id} id={s.id}>
                      {s.title === '' ? 'Untitled' : s.title}
                    </MenuItem>
                  ))}
                </Menu>
              </SubmenuTrigger>
            ) : (
              <MenuItem key={i.step} id={i.step}>
                {i.label}
              </MenuItem>
            ),
          )}
        </Menu>
      </MenuTrigger>
      <Popover triggerRef={root} isOpen={field !== null} onOpenChange={(o) => !o && close()} placement="bottom end">
        {field !== null ? (
          <Dialog aria-label={items.find((i) => i.step === step)?.label ?? field.label} style={{ padding: 'var(--space-4)' }}>
            <Heading slot="title" style={{ fontSize: 'var(--text-sm)', lineHeight: 'var(--text-sm-lh)', fontWeight: 'var(--weight-semibold)', marginBottom: 'var(--space-2)' }}>
              {items.find((i) => i.step === step)?.label ?? field.label}
            </Heading>
            <Form
              onSubmit={(e) => {
                e.preventDefault();
                send(action);
              }}
            >
              <TextField label={field.label} value={text} onChange={setText} autoFocus />
              <Button type="submit" variant="primary" size="sm" isDisabled={action === null}>
                Save
              </Button>
            </Form>
          </Dialog>
        ) : null}
      </Popover>
    </span>
  );
}
