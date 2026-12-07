import { describe, expect, it, vi } from 'vitest';
import { createTrayController, jobsLabel, trayIconKind, trayMenuModel, type TrayLike } from './tray';

function rig(over: { confirm?: boolean; windows?: number } = {}) {
  const menus: unknown[][] = [];
  const handlers: Record<string, () => void> = {};
  const tray = { setToolTip: vi.fn(), setContextMenu: vi.fn(), on: vi.fn((e: string, cb: () => void) => void (handlers[e] = cb)), destroy: vi.fn() } satisfies TrayLike;
  const deps = {
    createTray: vi.fn(() => tray),
    buildMenu: vi.fn((t: unknown[]) => (menus.push(t), t)),
    confirmQuit: vi.fn(async () => over.confirm ?? true),
    windowCount: vi.fn(() => over.windows ?? 0),
    openWindow: vi.fn(),
    quit: vi.fn(),
  };
  const ctl = createTrayController(deps);
  const item = (label: string) => (menus.at(-1) as { label?: string; click?: () => void }[]).find((i) => i.label === label)!;
  return { ctl, deps, tray, menus, handlers, item };
}

describe('tray menu model', () => {
  it('labels one and many jobs', () => {
    expect(jobsLabel(1)).toBe('1 job running');
    expect(jobsLabel(3)).toBe('3 jobs running');
    expect(trayMenuModel(2, { open: () => undefined, quit: () => undefined }).map((i) => i.label ?? '-')).toEqual(['Open Kine', '-', '2 jobs running', '-', 'Quit Kine']);
  });
});

describe('createTrayController', () => {
  it('window-all-closed with jobs running: no quit, tray created', () => {
    const r = rig();
    r.ctl.setCount(2);
    r.ctl.onAllWindowsClosed();
    expect(r.deps.quit).not.toHaveBeenCalled();
    expect(r.deps.createTray).toHaveBeenCalledOnce();
    expect(r.item('2 jobs running').label).toBe('2 jobs running');
  });

  it('window-all-closed with nothing running quits', () => {
    const r = rig();
    r.ctl.onAllWindowsClosed();
    expect(r.deps.quit).toHaveBeenCalledOnce();
    expect(r.deps.createTray).not.toHaveBeenCalled();
  });

  it('count changes refresh the menu; falling to 0 with no window removes the tray and quits', () => {
    const r = rig();
    r.ctl.setCount(2);
    r.ctl.onAllWindowsClosed();
    r.ctl.setCount(1);
    expect(r.item('1 job running')).toBeDefined();
    r.ctl.setCount(0);
    expect(r.tray.destroy).toHaveBeenCalledOnce();
    expect(r.ctl.hasTray()).toBe(false);
    expect(r.deps.quit).toHaveBeenCalledOnce();
  });

  it('Open Kine (menu or click) creates a window and drops the tray', () => {
    const r = rig();
    r.ctl.setCount(1);
    r.ctl.onAllWindowsClosed();
    r.item('Open Kine').click!();
    expect(r.deps.openWindow).toHaveBeenCalledOnce();
    expect(r.tray.destroy).toHaveBeenCalledOnce();
    r.ctl.onAllWindowsClosed();
    r.handlers['click']!();
    expect(r.deps.openWindow).toHaveBeenCalledTimes(2);
  });

  it('Quit with jobs running asks first and quits only on confirm', async () => {
    const no = rig({ confirm: false });
    no.ctl.setCount(1);
    no.ctl.onAllWindowsClosed();
    no.item('Quit Kine').click!();
    await Promise.resolve();
    expect(no.deps.confirmQuit).toHaveBeenCalledWith(1);
    expect(no.deps.quit).not.toHaveBeenCalled();
    const yes = rig({ confirm: true });
    yes.ctl.setCount(1);
    yes.ctl.onAllWindowsClosed();
    yes.item('Quit Kine').click!();
    await new Promise((res) => setTimeout(res, 0));
    expect(yes.deps.quit).toHaveBeenCalledOnce();
  });

  it('Quit with nothing running asks nothing', async () => {
    const r = rig();
    expect(await r.ctl.confirmQuitIfBusy()).toBe(true);
    expect(r.deps.confirmQuit).not.toHaveBeenCalled();
  });
});

describe('trayIconKind', () => {
  it('uses the template image on macOS and the colour icon elsewhere', () => {
    expect(trayIconKind('darwin')).toBe('template');
    expect(trayIconKind('win32')).toBe('colour');
    expect(trayIconKind('linux')).toBe('colour');
  });
});
