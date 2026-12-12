// The only bridge between the windows and the app.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('drag', {
  call: (name, ...args) => ipcRenderer.invoke('call', name, ...args),
  on: (channel, fn) => ipcRenderer.on(channel, (_e, data) => fn(data)),
  pathOf: (file) => webUtils.getPathForFile(file),
});
