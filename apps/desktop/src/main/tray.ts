// V15-T05: tray / menu-bar keep-alive while generations run (13 tray row, 01 §2: main owns the tray).
// The controller is pure logic over injected Electron parts so it is unit-tested without Electron.

export interface TrayMenuItem {
  label?: string;
  type?: 'separator';
  enabled?: boolean;
  click?: () => void;
}

export interface TrayLike {
  setToolTip(t: string): void;
  setContextMenu(menu: unknown): void;
  on(e: 'click', cb: () => void): void;
  destroy(): void;
}

export interface TrayDeps {
  /** Electron parts. */
  createTray(): TrayLike;
  buildMenu(template: TrayMenuItem[]): unknown;
  /** Quit confirm shown while jobs run; true = quit anyway. */
  confirmQuit(count: number): Promise<boolean>;
  /** Number of open windows (a tray is only needed while there are none). */
  windowCount(): number;
  openWindow(): void;
  quit(): void;
}

/** DUX21: macOS gets a monochrome template image (adapts to light/dark menu bars); others keep the colour icon. */
export function trayIconKind(platform: NodeJS.Platform): 'template' | 'colour' {
  return platform === 'darwin' ? 'template' : 'colour';
}

export function jobsLabel(count: number): string {
  if (count <= 0) return 'No jobs running';
  return count === 1 ? '1 job running' : `${count} jobs running`;
}

export function trayMenuModel(count: number, a: { open(): void; quit(): void }): TrayMenuItem[] {
  return [
    { label: 'Open Kine', click: a.open },
    { type: 'separator' },
    { label: jobsLabel(count), enabled: false },
    { type: 'separator' },
    { label: 'Quit Kine', click: a.quit },
  ];
}

export interface TrayController {
  /** The engine's `jobs.inFlight` count changed. */
  setCount(n: number): void;
  /** `window-all-closed`: keeps the app alive with a tray while jobs run, otherwise quits. */
  onAllWindowsClosed(): void;
  /** True when quitting needs no question (nothing running, or the user confirmed). */
  confirmQuitIfBusy(): Promise<boolean>;
  count(): number;
  hasTray(): boolean;
}

export function createTrayController(deps: TrayDeps): TrayController {
  let count = 0;
  let tray: TrayLike | null = null;

  const confirmQuitIfBusy = async (): Promise<boolean> => (count > 0 ? deps.confirmQuit(count) : true);
  const open = () => {
    removeTray();
    deps.openWindow();
  };
  const quitFromMenu = () => {
    void confirmQuitIfBusy().then((ok) => {
      if (ok) deps.quit();
    });
  };
  const refresh = () => {
    if (tray === null) return;
    tray.setToolTip(`Kine: ${jobsLabel(count)}`);
    tray.setContextMenu(deps.buildMenu(trayMenuModel(count, { open, quit: quitFromMenu })));
  };
  function removeTray(): void {
    tray?.destroy();
    tray = null;
  }
  const showTray = () => {
    if (tray !== null) return;
    tray = deps.createTray();
    tray.on('click', open);
    refresh();
  };

  return {
    setCount(n) {
      count = n;
      if (tray === null) return;
      if (n === 0 && deps.windowCount() === 0) {
        removeTray();
        deps.quit();
        return;
      }
      refresh();
    },
    onAllWindowsClosed() {
      if (count > 0) showTray();
      else deps.quit();
    },
    confirmQuitIfBusy,
    count: () => count,
    hasTray: () => tray !== null,
  };
}
