const {BrowserWindow, screen} = require('electron');
const path = require('node:path');
function seat(win) {
  if (win.isDestroyed()) return;
  if (process.platform === 'darwin') {
    win.setVisibleOnAllWorkspaces(true, {visibleOnFullScreen: false});
    win.setHiddenInMissionControl(true);
    win.setAlwaysOnTop(true, 'main-menu', -2);
    win.setIgnoreMouseEvents(true);
    return;
  }
  if (process.platform === 'win32') {
    win.setAlwaysOnTop(true, 'pop-up-menu');
    win.setIgnoreMouseEvents(true);
  }
}

function createHost(display) {
  const win = new BrowserWindow({
    x: display.bounds.x,
    y: display.bounds.y,
    width: display.bounds.width,
    height: display.bounds.height,
    transparent: true,
    frame: false,
    hasShadow: false,
    focusable: false,
    skipTaskbar: true,
    resizable: false,
    movable: false,
    show: false,
    roundedCorners: false,
    enableLargerThanScreen: true,
    backgroundColor: '#00000000',
    title: '栖景桌面',
    webPreferences: {
      preload: path.join(__dirname, 'overlay-preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false
    }
  });
  let ready = false;
  let pending = null;
  let pendingSurfaces = null;
  win.webContents.setWindowOpenHandler(() => ({action: 'deny'}));
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.webContents.on('did-finish-load', () => {
    ready = true;
    if (pending) win.webContents.send('scene', pending);
    if (pendingSurfaces) win.webContents.send('surfaces', pendingSurfaces);
  });
  win.loadFile(path.join(__dirname, 'overlay.html'));
  function send(payload) {
    pending = payload;
    if (ready && !win.isDestroyed()) win.webContents.send('scene', payload);
  }
  function sendSurfaces(payload) {
    pendingSurfaces = payload;
    if (ready && !win.isDestroyed()) win.webContents.send('surfaces', payload);
  }
  function summon() {
    if (ready && !win.isDestroyed()) win.webContents.send('summon');
  }
  return {id: display.id, win, send, sendSurfaces, summon};
}

function create() {
  const hosts = new Map();
  let latest = {scene: 'off', wind: 0, density: 1, audible: false};

  function layout() {
    const displays = screen.getAllDisplays();
    const alive = new Set(displays.map(item => item.id));
    for (const [id, host] of hosts) {
      if (alive.has(id) && !host.win.isDestroyed()) continue;
      if (!host.win.isDestroyed()) host.win.destroy();
      hosts.delete(id);
    }
    for (const display of displays) {
      const current = hosts.get(display.id);
      if (!current || current.win.isDestroyed()) {
        hosts.set(display.id, createHost(display));
        continue;
      }
      current.win.setBounds(display.bounds);
      seat(current.win);
    }
  }

  function sync(payload) {
    latest = payload && typeof payload === 'object' ? payload : latest;
    layout();
    const primary = screen.getPrimaryDisplay().id;
    const show = latest.scene && latest.scene !== 'off';
    for (const host of hosts.values()) {
      if (host.win.isDestroyed()) continue;
      host.send({...latest, audible: Boolean(latest.audible) && host.id === primary});
      if (!show) {
        if (host.win.isVisible()) host.win.hide();
        continue;
      }
      seat(host.win);
      if (!host.win.isVisible()) host.win.showInactive();
      seat(host.win);
    }
  }

  function surfaces(map) {
    for (const [id, host] of hosts) {
      if (host.win.isDestroyed()) continue;
      host.sendSurfaces(map && map.get ? (map.get(id) || {windows: [], dock: null, top: 0}) : {windows: [], dock: null, top: 0});
    }
  }

  function summon() {
    for (const host of hosts.values()) if (!host.win.isDestroyed()) host.summon();
  }

  function close() {
    for (const host of hosts.values()) if (!host.win.isDestroyed()) host.win.destroy();
    hosts.clear();
  }

  return {sync, surfaces, summon, close};
}

module.exports = {create};
