const {BrowserWindow, ipcMain, screen} = require('electron');
const {spawn} = require('node:child_process');
const path = require('node:path');

let lifter = null;

function lifterProcess() {
  if (lifter && lifter.exitCode == null && !lifter.killed) return lifter;
  const command = "Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public class QuietTop{[DllImport(\"user32.dll\")]public static extern bool SetProcessDpiAwarenessContext(IntPtr v);[DllImport(\"user32.dll\")]public static extern bool SetWindowPos(IntPtr h,IntPtr a,int x,int y,int cx,int cy,uint f);public static void Place(long h,int x,int y,int w,int hh){SetProcessDpiAwarenessContext(new IntPtr(-4));SetWindowPos(new IntPtr(h),new IntPtr(-1),x,y,w,hh,16);}public static void Lift(long h){SetProcessDpiAwarenessContext(new IntPtr(-4));SetWindowPos(new IntPtr(h),new IntPtr(-1),0,0,0,0,19);}}'; while ($true) { $line = [Console]::In.ReadLine(); if ($null -eq $line -or $line -eq 'quit') { break }; if ($line -match '^(\\d+)\\s+(-?\\d+)\\s+(-?\\d+)\\s+(\\d+)\\s+(\\d+)$') { [void][QuietTop]::Place([int64]$Matches[1],[int]$Matches[2],[int]$Matches[3],[int]$Matches[4],[int]$Matches[5]) } elseif ($line -match '^\\d+$') { [void][QuietTop]::Lift([int64]$line) } }";
  const child = spawn('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', command], {windowsHide: true, stdio: ['pipe', 'ignore', 'ignore']});
  child.on('error', () => { if (lifter === child) lifter = null; });
  child.on('exit', () => { if (lifter === child) lifter = null; });
  if (child.stdin) child.stdin.on('error', () => {});
  lifter = child;
  return child;
}

function hwndOf(win) {
  try {
    const hwnd = win.getNativeWindowHandle().readBigUInt64LE(0).toString();
    return /^\d+$/.test(hwnd) ? hwnd : '';
  } catch {
    return '';
  }
}

function coverDisplay(win, bounds) {
  if (process.platform !== 'win32' || !win || win.isDestroyed() || !bounds) return;
  try {
    if (!win.isFullScreen()) win.setFullScreen(true);
  } catch { /* the transparent window still gets placed below */ }
  placeOverlay(win, bounds);
}

function placeOverlay(win, bounds) {
  if (process.platform !== 'win32' || !win || win.isDestroyed() || !win.isVisible() || !bounds) return;
  const hwnd = hwndOf(win);
  if (!hwnd) return;
  const phys = screen.dipToScreenRect(win, bounds);
  const child = lifterProcess();
  if (!child.stdin || !child.stdin.writable) return;
  child.stdin.write(`${hwnd} ${Math.round(phys.x)} ${Math.round(phys.y)} ${Math.round(phys.width)} ${Math.round(phys.height)}\n`);
}

function seat(win) {
  if (win.isDestroyed()) return;
  const open = win.quietHot === true;
  if (process.platform === 'darwin') {
    win.setVisibleOnAllWorkspaces(true, {visibleOnFullScreen: false});
    win.setHiddenInMissionControl(true);
    win.setAlwaysOnTop(true, 'main-menu', -2);
  } else if (process.platform === 'win32') {
    win.setAlwaysOnTop(true, 'screen-saver');
  }
  win.setIgnoreMouseEvents(!open, {forward: true});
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
    thickFrame: false,
    fullscreenable: true,
    enableLargerThanScreen: true,
    backgroundColor: '#00000000',
    title: 'QuietOverlay',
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
  return {id: display.id, bounds: display.bounds, win, send, sendSurfaces, summon};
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
      current.bounds = display.bounds;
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
      host.send({...latest, sound: Boolean(latest.audible), audible: Boolean(latest.audible) && host.id === primary});
      if (!show) {
        if (host.win.isVisible()) host.win.hide();
        continue;
      }
      seat(host.win);
      if (!host.win.isVisible()) host.win.showInactive();
      seat(host.win);
      coverDisplay(host.win, host.bounds);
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

  function onHot(event, hot) {
    for (const host of hosts.values()) {
      if (host.win.isDestroyed() || event.sender !== host.win.webContents) continue;
      host.win.quietHot = Boolean(hot);
      seat(host.win);
    }
  }
  ipcMain.on('overlay-hot', onHot);
  const liftTimer = setInterval(() => {
    if (!latest.scene || latest.scene === 'off') return;
    for (const host of hosts.values()) coverDisplay(host.win, host.bounds);
  }, 1500);

  function close() {
    clearInterval(liftTimer);
    if (lifter && lifter.stdin && lifter.stdin.writable) lifter.stdin.write('quit\n');
    ipcMain.removeListener('overlay-hot', onHot);
    for (const host of hosts.values()) if (!host.win.isDestroyed()) host.win.destroy();
    hosts.clear();
  }

  return {sync, surfaces, summon, close};
}

module.exports = {create};
