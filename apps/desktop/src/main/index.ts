import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, protocol } from 'electron';
import {
  APP_HOST,
  APP_SCHEME,
  applySecurityHandlers,
  serveAppRequest,
} from './security';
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

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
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
  void win.loadURL(devUrl ?? `${APP_SCHEME}://${APP_HOST}/index.html`);
}

void app.whenReady().then(() => {
  registerAppProtocol();
  createWindow();
});

app.on('window-all-closed', () => {
  app.quit();
});
