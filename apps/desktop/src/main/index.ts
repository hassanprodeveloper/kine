import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, Tray, MessageChannelMain, nativeTheme, Notification, protocol, safeStorage, screen, shell, utilityProcess } from 'electron';
import {
  APP_HOST,
  APP_SCHEME,
  applySecurityHandlers,
  forbiddenDebugSwitch,
  serveAppRequest,
} from './security';
import enginePath from '../engine/index?modulePath';
import icon from '../../resources/icon.png?asset';
import trayTemplate1x from '../../resources/trayTemplate.png?asset';
import trayTemplate2x from '../../resources/trayTemplate@2x.png?asset';
import { showNotification } from './notifier';
import { createTrayController, trayIconKind } from './tray';
import { brokerPort, broadcastEngineFatal, EngineSupervisor, createRelaunchGate, PORT_LOST_CHANNEL, RELAUNCH_CHANNEL } from './engine-supervisor';
import { spawn as spawnProcess } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { rm } from 'node:fs/promises';
import { createExportFolderChooser, HostRpcServer, videosFolder } from './host-rpc';
import { createExportRenderSink, type SinkChild, type SinkWritable } from './export-render';
import { handleMediaRequest, MEDIA_SCHEME } from './media-protocol';
import { SecretVault } from './secret-vault';
import { installTestHooks } from './test-hooks';
import { shouldHideWindow } from './test-window';
import { LEGACY_USER_DATA_NAME, migrateLegacyUserData, resolveProjectsRoot, resolveUserDataDir, resolveUserDataPath } from './user-data';
import { loadWindowState, MIN_WINDOW_SIZE, type WindowStateFs, WindowStateSaver, windowStateFile } from './window-state';
import { createWindowWithBackground } from './window-background';

// DL-76: resolve userData first and always pin it, so productName "Kine" never moves it; then name the app.
// DL-95 (2): move the legacy folder first (only without a KINE_USER_DATA override).
const appDataDir = app.getPath('appData');
const userData =
  resolveUserDataDir(process.env) === null ? migrateLegacyUserData({ appData: appDataDir, fs }) : resolveUserDataPath(process.env, appDataDir);
fs.mkdirSync(userData, { recursive: true });
app.setPath('userData', userData);
app.setName('Kine');

// PL-6 / Q-1-3: the lock is scoped to the userData directory (set above), so parallel runs with
// different KINE_USER_DATA do not block each other.
const debugSwitch = forbiddenDebugSwitch(process.argv, app.isPackaged);
if (debugSwitch !== null) {
  console.error(`[security] refusing to start with ${debugSwitch} in a packaged build`);
  app.exit(1);
}
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit(); // all further setup below is gated on gotLock

app.enableSandbox();
protocol.registerSchemesAsPrivileged([
  { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
  // 03 §7: no bypassCSP; `stream` for <video> range playback.
  { scheme: MEDIA_SCHEME, privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true } },
]);

const rendererRoot = path.join(import.meta.dirname, '../renderer');
const devUrl = !app.isPackaged ? process.env['ELECTRON_RENDERER_URL'] : undefined;

function registerAppProtocol(): void {
  protocol.handle(APP_SCHEME, (request) => serveAppRequest(rendererRoot, request.url));
}

function registerMediaProtocol(): void {
  // Asset id -> path is the engine's job (Q-1-29); the URL never names a path.
  protocol.handle(MEDIA_SCHEME, (request) =>
    handleMediaRequest(request, { resolve: (projectId, assetId, variant) => hostRpc.call('media.resolve', { projectId, assetId, variant }) }),
  );
}

const supervisor = new EngineSupervisor({
  fork: () => utilityProcess.fork(enginePath, [], { serviceName: 'kine-engine', stdio: 'inherit' }),
  initMessage: () => ({
    type: 'init',
    packaged: app.isPackaged,
    appVersion: app.getVersion(),
    paths: {
      userData: app.getPath('userData'),
      projectsRoot: resolveProjectsRoot({ env: process.env, platform: process.platform, userData: app.getPath('userData') }),
      legacyUserData: path.join(appDataDir, LEGACY_USER_DATA_NAME),
      resources: app.isPackaged ? process.resourcesPath : path.resolve(import.meta.dirname, '../../resources'),
      ...(videosFolder(app) === null ? {} : { videos: videosFolder(app) as string }),
      temp: app.getPath('temp'),
      // Q-1-56 / Q-1-39: repo `migrations/` in dev and test, `<resources>/migrations` packaged.
      migrations: app.isPackaged
        ? path.join(process.resourcesPath, 'migrations')
        : path.resolve(import.meta.dirname, '../../../../migrations'),
    },
  }),
  createChannel: () => new MessageChannelMain(),
});

if (__KINE_TEST_MODE__) installTestHooks(supervisor);

// Host RPC (Q-1-29): the engine reaches safeStorage, shell and dialogs only through this server.
// V15-T05: tray keep-alive while generations run; Quit with jobs in flight asks first.
let quitApproved = false;
// DUX21 / A-U9-5: macOS template image (1x + 2x representations); other platforms keep the colour icon.
function trayImage(): Electron.NativeImage {
  if (trayIconKind(process.platform) === 'colour') return nativeImage.createFromPath(icon).resize({ width: 16, height: 16 });
  const img = nativeImage.createEmpty();
  img.addRepresentation({ scaleFactor: 1, width: 16, height: 16, buffer: fs.readFileSync(trayTemplate1x) });
  img.addRepresentation({ scaleFactor: 2, width: 32, height: 32, buffer: fs.readFileSync(trayTemplate2x) });
  img.setTemplateImage(true);
  return img;
}
const trayCtl = createTrayController({
  createTray: () => new Tray(trayImage()),
  buildMenu: (t) => Menu.buildFromTemplate(t as Electron.MenuItemConstructorOptions[]),
  confirmQuit: async (n) => {
    const r = await dialog.showMessageBox({
      type: 'question',
      message: n === 1 ? '1 job is still running' : `${n} jobs are still running`,
      detail: 'Quitting Kine stops waiting for them.',
      buttons: ['Quit', 'Keep running'],
      defaultId: 1,
      cancelId: 1,
    });
    return r.response === 0;
  },
  windowCount: () => BrowserWindow.getAllWindows().length,
  openWindow: () => createWindow(),
  quit: () => {
    quitApproved = true;
    app.quit();
  },
});

// E4-T03b: the render-path sink. Paths and ffmpeg args come only from the engine (host RPC).
const exportRenderSink = createExportRenderSink({
  callEngine: (method, params) => hostRpc.call(method as never, params as never),
  spawn: (cmd, args, opts) => spawnProcess(cmd, args, opts) as unknown as SinkChild,
  fs: { createWriteStream: (p) => createWriteStream(p) as unknown as SinkWritable, rm: (p) => rm(p, { force: true }) },
  now: Date.now,
});

const EXPORT_RENDER_PREFIX = 'kine:export-render:';

const hostRpc = new HostRpcServer(
  { post: (m) => supervisor.post(m), onMessage: (cb) => supervisor.onMessage(cb) },
  {
    vault: new SecretVault(safeStorage),
    shell: {
      trashItem: (p) => shell.trashItem(p),
      showItemInFolder: (p) => shell.showItemInFolder(p),
      openExternal: (u) => shell.openExternal(u),
    },
    openDirectory: async () => {
      const win = BrowserWindow.getFocusedWindow();
      const opts = { properties: ['openDirectory' as const, 'createDirectory' as const] };
      const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
      return r.canceled ? null : (r.filePaths[0] ?? null);
    },
    // DL-101 (2): the export folder picker; the engine only ever receives a path this dialog returned.
    chooseExportFolder: createExportFolderChooser({
      dialog: {
        showOpenDialog: (win, o) => (win ? dialog.showOpenDialog(win as BrowserWindow, o as never) : dialog.showOpenDialog(o as never)),
      },
      app,
      filmsRoot: resolveProjectsRoot({ env: process.env, platform: process.platform, userData: app.getPath('userData') }),
      getWindow: () => BrowserWindow.getFocusedWindow(),
    }),
    // Q-2-65: `{canceled, filePaths}`; a cancel or an empty list is "no file". Extensions carry no dots.
    openFile: async (filters) => {
      const win = BrowserWindow.getFocusedWindow();
      const opts = { properties: ['openFile' as const], filters };
      const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
      return r.canceled ? null : (r.filePaths[0] ?? null);
    },
    // V14-T08: shown only while the window is in the background; a click focuses it and tells the renderer to open the target.
    notify: (e) =>
      void showNotification(
        { Notification, window: () => BrowserWindow.getAllWindows()[0], route: (t) => BrowserWindow.getAllWindows()[0]?.webContents.send('kine:open-target', t) },
        e,
      ),
    jobsInFlight: (n) => trayCtl.setCount(n),
    abortRender: (exportId) => exportRenderSink.abortRender(exportId),
    warn: (m) => console.warn(m),
  },
);
if (gotLock) hostRpc.start();

const windowStateFs: WindowStateFs = {
  readFile: (p) => fs.readFileSync(p, 'utf8'),
  writeFile: (p, data) => fs.writeFileSync(p, data),
  rename: (from, to) => fs.renameSync(from, to),
};

// Test builds never show or focus the window; KINE_SHOW_WINDOW=1 opts back in. Release builds are unaffected.
const hideWindow = shouldHideWindow(__KINE_TEST_MODE__, process.env);

function createWindow(): void {
  // G8: minimum 1100 by 700; size and position are remembered in userData (KINE_USER_DATA honoured above).
  const stateFile = windowStateFile(app.getPath('userData'));
  const bounds = loadWindowState(windowStateFs, stateFile, screen.getAllDisplays().map((d) => d.bounds));
  const win = createWindowWithBackground(BrowserWindow, {
    ...bounds,
    // Hidden test window still paints (paintWhenInitiallyHidden defaults to true); nothing calls show()/focus().
    ...(hideWindow ? { show: false } : {}),
    minWidth: MIN_WINDOW_SIZE.width,
    minHeight: MIN_WINDOW_SIZE.height,
    // Design handoff: 44px title bar drawn by the renderer; 12px lights centred, 14px from the left.
    ...(process.platform === 'darwin' ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 14, y: 16 } } : {}),
    icon,
    webPreferences: {
      preload: path.join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  }, nativeTheme.shouldUseDarkColors ? 'dark' : 'light'); // saved theme is renderer-local (no IPC to main): OS theme stands in
  const saver = new WindowStateSaver(windowStateFs, stateFile, () => win.getNormalBounds());
  win.on('resize', () => saver.schedule());
  win.on('move', () => saver.schedule());
  win.on('close', () => saver.flush());
  applySecurityHandlers(win.webContents, devUrl);
  // E4-T03b: a window close or reload during a render is a renderer abort.
  win.on('closed', () => exportRenderSink.windowGone());
  win.webContents.on('did-start-navigation', (_e, _url, isInPlace, isMainFrame) => {
    if (isMainFrame && !isInPlace) exportRenderSink.windowGone();
  });
  // 03 §6: one port per window, only to the app's own origin; again after every (re)load.
  win.webContents.on('did-finish-load', () => {
    brokerPort(win.webContents, supervisor, devUrl);
  });
  void win.loadURL(devUrl ?? `${APP_SCHEME}://${APP_HOST}/index.html`);
}

app.on('second-instance', () => {
  const win = BrowserWindow.getAllWindows()[0];
  if (win === undefined || hideWindow) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});

void app.whenReady().then(() => {
  // A second instance on the same userData must not start an engine (it would touch app.db): it only quits.
  if (!gotLock) return;
  if (process.platform === 'darwin' && !app.isPackaged) app.dock?.setIcon(icon);
  if (hideWindow && process.platform === 'darwin') {
    // No Dock icon and no app activation, so a test launch cannot take focus from the user.
    app.setActivationPolicy('accessory');
    app.dock?.hide();
  }
  registerAppProtocol();
  registerMediaProtocol();
  supervisor.start();
  supervisor.onDown(() => {
    hostRpc.engineDown();
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w.isDestroyed()) w.webContents.send(PORT_LOST_CHANNEL);
    }
  });
  supervisor.onRestart(() => {
    for (const w of BrowserWindow.getAllWindows()) brokerPort(w.webContents, supervisor, devUrl);
  });
  const relaunchGate = createRelaunchGate();
  supervisor.onFatal(() => {
    relaunchGate.markFatal();
    broadcastEngineFatal(BrowserWindow.getAllWindows());
  });
  // app.exit skips before-quit (Electron docs, V15-T05 research): the engine is already down, so no jobs are lost here.
  ipcMain.on(RELAUNCH_CHANNEL, (e) => {
    if (!relaunchGate.allow() || BrowserWindow.fromWebContents(e.sender) === null) return;
    app.relaunch();
    app.exit(0);
  });
  // E4-T03b: six invoke channels for the renderer's render loop; only app windows may call them.
  for (const op of ['open', 'writeAudio', 'startVideo', 'writeFrame', 'finish', 'abort'] as const) {
    ipcMain.handle(`${EXPORT_RENDER_PREFIX}${op}`, async (e, payload: unknown) => {
      if (BrowserWindow.fromWebContents(e.sender) === null) throw new Error('permission_denied');
      const r = await exportRenderSink[op](payload);
      return r ?? null;
    });
  }
  createWindow();
});

app.on('before-quit', (e) => {
  if (!quitApproved && trayCtl.count() > 0) {
    e.preventDefault();
    void trayCtl.confirmQuitIfBusy().then((ok) => {
      if (ok) {
        quitApproved = true;
        app.quit();
      }
    });
    return;
  }
  supervisor.stop();
});

app.on('window-all-closed', () => {
  trayCtl.onAllWindowsClosed();
});
