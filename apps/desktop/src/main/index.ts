import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, dialog, MessageChannelMain, protocol, utilityProcess } from 'electron';
import {
  APP_HOST,
  APP_SCHEME,
  applySecurityHandlers,
  serveAppRequest,
} from './security';
import enginePath from '../engine/index?modulePath';
import icon from '../../resources/icon.png?asset';
import { brokerPort, EngineSupervisor, PORT_LOST_CHANNEL } from './engine-supervisor';
import { installTestHooks } from './test-hooks';
import { resolveUserDataDir } from './user-data';

const userData = resolveUserDataDir(process.env);
if (userData !== null) {
  fs.mkdirSync(userData, { recursive: true });
  app.setPath('userData', userData);
}

app.enableSandbox();
protocol.registerSchemesAsPrivileged([
  { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

const rendererRoot = path.join(import.meta.dirname, '../renderer');
const devUrl = !app.isPackaged ? process.env['ELECTRON_RENDERER_URL'] : undefined;

function registerAppProtocol(): void {
  protocol.handle(APP_SCHEME, (request) => serveAppRequest(rendererRoot, request.url));
}

const supervisor = new EngineSupervisor({
  fork: () => utilityProcess.fork(enginePath, [], { serviceName: 'kine-engine', stdio: 'inherit' }),
  initMessage: () => ({
    type: 'init',
    packaged: app.isPackaged,
    paths: {
      userData: app.getPath('userData'),
      projectsRoot: path.join(app.getPath('userData'), 'projects'),
      resources: app.isPackaged ? process.resourcesPath : path.resolve(import.meta.dirname, '../../resources'),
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

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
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
  });
  applySecurityHandlers(win.webContents, devUrl);
  // 03 §6: one port per window, only to the app's own origin; again after every (re)load.
  win.webContents.on('did-finish-load', () => {
    brokerPort(win.webContents, supervisor, devUrl);
  });
  void win.loadURL(devUrl ?? `${APP_SCHEME}://${APP_HOST}/index.html`);
}

void app.whenReady().then(() => {
  if (process.platform === 'darwin' && !app.isPackaged) app.dock?.setIcon(icon);
  registerAppProtocol();
  supervisor.start();
  supervisor.onDown(() => {
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w.isDestroyed()) w.webContents.send(PORT_LOST_CHANNEL);
    }
  });
  supervisor.onRestart(() => {
    for (const w of BrowserWindow.getAllWindows()) brokerPort(w.webContents, supervisor, devUrl);
  });
  supervisor.onFatal(() => {
    dialog.showErrorBox('Kine engine stopped', 'The Kine engine crashed repeatedly and was not restarted. Please restart Kine.');
  });
  createWindow();
});

app.on('before-quit', () => {
  supervisor.stop();
});

app.on('window-all-closed', () => {
  app.quit();
});
