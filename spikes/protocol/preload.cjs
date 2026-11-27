// Sandboxed preload (contextIsolation + sandbox): exposes only `report` for bench results.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('spike', {
  report: (result) => ipcRenderer.send('bench-result', result),
});
