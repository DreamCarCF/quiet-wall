const {contextBridge, ipcRenderer} = require('electron');
contextBridge.exposeInMainWorld('quietOverlay', {
  onScene: fn => ipcRenderer.on('scene', (_event, value) => fn(value)),
  onSurfaces: fn => ipcRenderer.on('surfaces', (_event, value) => fn(value)),
  onSummon: fn => ipcRenderer.on('summon', () => fn()),
  setHot: hot => ipcRenderer.send('overlay-hot', Boolean(hot))
});
