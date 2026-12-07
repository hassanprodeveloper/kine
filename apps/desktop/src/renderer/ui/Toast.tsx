// Toast (components/Toast.md, bundle.css k-toast): a transient result message in the bottom-right corner.
// G3: toasts confirm results only. The spec has no tone, variant or error field on purpose; an error that needs a
// decision goes to the card's error state or a Banner instead.

import { Button } from './kit';

/** Toast.md: auto-dismiss after 6 seconds unless the toast has an action (owner question Q13, default 6 s). */
export const TOAST_DURATION_MS = 6000;

export interface ToastAction {
  label: string;
  onAction: () => void;
}

export interface ToastSpec {
  title: string;
  text?: string;
  action?: ToastAction;
}

export interface ToastEntry extends ToastSpec {
  id: number;
}

export interface ToastTimers {
  set: (fn: () => void, ms: number) => unknown;
  clear: (handle: unknown) => void;
}

const browserTimers: ToastTimers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/** The toast queue. Pure apart from the injected timers, so dismiss timing is unit-testable. */
export function createToaster(timers: ToastTimers = browserTimers) {
  let entries: readonly ToastEntry[] = [];
  let nextId = 1;
  const handles = new Map<number, unknown>();
  const listeners = new Set<() => void>();
  const emit = (): void => listeners.forEach((l) => l());

  const dismiss = (id: number): void => {
    const handle = handles.get(id);
    if (handle !== undefined) timers.clear(handle);
    handles.delete(id);
    if (!entries.some((e) => e.id === id)) return;
    entries = entries.filter((e) => e.id !== id);
    emit();
  };

  const show = (spec: ToastSpec): number => {
    const id = nextId++;
    entries = [...entries, { ...spec, id }];
    if (spec.action === undefined) handles.set(id, timers.set(() => dismiss(id), TOAST_DURATION_MS));
    emit();
    return id;
  };

  return {
    show,
    dismiss,
    entries: (): readonly ToastEntry[] => entries,
    subscribe: (listener: () => void): (() => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type Toaster = ReturnType<typeof createToaster>;

/** The app-wide queue that ToastHost (mounted in AppShell) renders. */
export const toaster: Toaster = createToaster();

/** Shows a result toast; returns its id. */
export const toast = (spec: ToastSpec): number => toaster.show(spec);

export interface ToastProps extends ToastSpec {
  onDismiss?: () => void;
}

/** One toast. Running its action also dismisses it, since an action toast never times out. */
export function Toast({ title, text, action, onDismiss }: ToastProps) {
  return (
    <div className="k-toast" role="status">
      <div>
        <div className="k-toast__title">{title}</div>
        {text !== undefined ? <div className="k-toast__text">{text}</div> : null}
      </div>
      {action !== undefined ? (
        <Button
          variant="secondary"
          size="sm"
          onPress={() => {
            action.onAction();
            onDismiss?.();
          }}
        >
          {action.label}
        </Button>
      ) : null}
    </div>
  );
}
