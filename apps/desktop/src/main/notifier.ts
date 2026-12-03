// OS notifications (V14-T08, 13 §12, 09 §3, Q17): shown only while the window is in the background; a click focuses the window
// and routes to the target. Electron's `Notification` is main-process only and needs app ready (research V14-T08).
import type { NotificationRaised } from '@kine/schema';

export interface NotifierWindow {
  isFocused(): boolean;
  isMinimized(): boolean;
  restore(): void;
  show(): void;
  focus(): void;
}
interface NotificationLike {
  on(event: 'click', cb: () => void): unknown;
  show(): void;
}
export interface NotifierDeps {
  Notification: { new (o: { title: string; body: string }): NotificationLike; isSupported(): boolean };
  window(): NotifierWindow | undefined;
  /** Tells the renderer to open the target. */
  route(target: NotificationRaised['target']): void;
}

export function showNotification(deps: NotifierDeps, e: NotificationRaised): boolean {
  const win = deps.window();
  if (win === undefined || win.isFocused() || !deps.Notification.isSupported()) return false;
  const n = new deps.Notification({ title: e.title, body: e.body });
  n.on('click', () => {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    deps.route(e.target);
  });
  n.show();
  return true;
}
