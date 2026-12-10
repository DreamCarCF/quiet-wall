const {spawn} = require('node:child_process');
const path = require('node:path');

function dockFromWorkArea(bounds, workArea) {
  const top = workArea.y - bounds.y;
  const left = workArea.x - bounds.x;
  const bottom = bounds.height - top - workArea.height;
  const right = bounds.width - left - workArea.width;
  if (bottom >= 24) return {side: 'bottom', x: 0, y: bounds.height - bottom, w: bounds.width, h: bottom};
  if (left >= 24) return {side: 'left', x: 0, y: 0, w: left, h: bounds.height};
  if (right >= 24) return {side: 'right', x: bounds.width - right, y: 0, w: right, h: bounds.height};
  if (top >= 40) return {side: 'top', x: 0, y: 0, w: bounds.width, h: top};
  return null;
}

function parseDock(text) {
  const nums = String(text || '').match(/-?\d+(?:\.\d+)?/g);
  if (!nums || nums.length < 4) return null;
  const [x, y, w, h] = nums.slice(0, 4).map(Number);
  if (![x, y, w, h].every(Number.isFinite) || w < 24 || h < 16) return null;
  return {x, y, w, h};
}

function sideOf(rect, bounds) {
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  if (rect.w >= rect.h) return cy > bounds.y + bounds.height * 0.55 ? 'bottom' : 'top';
  return cx < bounds.x + bounds.width * 0.5 ? 'left' : 'right';
}

function localDock(bounds, rect) {
  if (!rect) return null;
  const x = rect.x - bounds.x;
  const y = rect.y - bounds.y;
  if (x + rect.w < 8 || y + rect.h < 8 || x > bounds.width - 8 || y > bounds.height - 8) return null;
  return {side: sideOf(rect, bounds), x, y, w: rect.w, h: rect.h};
}

const SHELL = new Set(['Progman', 'WorkerW', 'Shell_TrayWnd', 'Shell_SecondaryTrayWnd']);

function usableWindow(win) {
  if (!win || !Number.isFinite(win.x) || !Number.isFinite(win.y) || !Number.isFinite(win.w) || !Number.isFinite(win.h)) return false;
  if (win.w < 40 || win.h < 40) return false;
  if (win.cls && SHELL.has(win.cls)) return false;
  if (win.title === 'QuietOverlay') return false;
  return true;
}

function intersectDip(display, phys, win) {
  const scale = display.scaleFactor || 1;
  if (!phys || scale <= 0) return null;
  const x1 = Math.max(win.x, phys.x);
  const y1 = Math.max(win.y, phys.y);
  const x2 = Math.min(win.x + win.w, phys.x + phys.width);
  const y2 = Math.min(win.y + win.h, phys.y + phys.height);
  if (x2 - x1 < 40 || y2 - y1 < 40) return null;
  return {
    x: display.bounds.x + (x1 - phys.x) / scale,
    y: display.bounds.y + (y1 - phys.y) / scale,
    w: (x2 - x1) / scale,
    h: (y2 - y1) / scale
  };
}

function assignWindows(displays, windows, physicalOf) {
  const placed = [];
  for (const win of windows) {
    if (!usableWindow(win)) continue;
    for (const display of displays) {
      const piece = intersectDip(display, physicalOf(display), win);
      if (!piece) continue;
      const same = placed.some(other => Math.abs(other.x - piece.x) < 8 && Math.abs(other.y - piece.y) < 8 && Math.abs(other.w - piece.w) < 24 && Math.abs(other.h - piece.h) < 24);
      if (!same) placed.push(piece);
    }
  }
  return placed;
}

function clipWindow(bounds, win) {
  const x = win.x - bounds.x;
  const y = win.y - bounds.y;
  if (x + win.w < 8 || y + win.h < 8 || x > bounds.width - 8 || y > bounds.height - 8) return null;
  return {x, y, w: win.w, h: win.h};
}

function dipWindows(windows, convert) {
  if (typeof convert !== 'function') return windows;
  const next = [];
  for (const win of windows) {
    let dip = null;
    try { dip = convert(win); } catch { dip = null; }
    if (!dip) continue;
    const x = Number(dip.x);
    const y = Number(dip.y);
    const w = Number(dip.width != null ? dip.width : dip.w);
    const h = Number(dip.height != null ? dip.height : dip.h);
    if (![x, y, w, h].every(Number.isFinite)) continue;
    next.push({x, y, w, h});
  }
  return next;
}

function pack(display, windows, dockRect) {
  const bounds = display.bounds;
  const work = display.workArea;
  const local = [];
  for (const win of windows) {
    const clipped = clipWindow(bounds, win);
    if (clipped) local.push(clipped);
  }
  local.sort((a, b) => b.w * b.h - a.w * a.h);
  const dock = localDock(bounds, dockRect) || dockFromWorkArea(bounds, work);
  const top = Math.max(0, Math.min(64, work.y - bounds.y));
  return {windows: local.slice(0, 16), dock, top};
}

function watch(desktop) {
  const {screen} = require('electron');
  let windows = [];
  let dockRect = null;
  let stopped = false;
  let readingDock = false;
  const script = path.join(__dirname, 'surfaces.swift');
  const child = process.platform === 'darwin'
    ? spawn('swift', [script], {stdio: ['ignore', 'pipe', 'ignore']})
    : spawnWindows();
  let buf = '';
  if (child && child.stdout) {
    child.stdout.on('data', chunk => {
      buf += chunk.toString();
      let idx;
      while ((idx = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (!line) continue;
        try {
          const parsed = JSON.parse(line);
          if (Array.isArray(parsed)) windows = parsed.filter(item => item && Number.isFinite(item.x) && Number.isFinite(item.w));
        } catch { /* ignore a partial line */ }
      }
    });
    child.on('error', () => {});
  }

  async function refreshDock() {
    if (process.platform !== 'darwin' || readingDock || stopped) return;
    readingDock = true;
    try {
      const {execFile} = require('node:child_process');
      const text = await new Promise(resolve => {
        execFile('osascript', ['-e', 'tell application "System Events" to tell process "Dock" to get {position, size} of list 1'], {timeout: 2500}, (error, stdout) => {
          resolve(error ? '' : stdout);
        });
      });
      const parsed = parseDock(text);
      if (parsed) dockRect = parsed;
    } finally {
      readingDock = false;
    }
  }

  function publish() {
    if (stopped || !desktop) return;
    const map = new Map();
    const displays = screen.getAllDisplays();
    const listed = process.platform === 'win32'
      ? assignWindows(displays, windows, display => screen.dipToScreenRect(null, display.bounds))
      : windows;
    for (const display of displays) map.set(display.id, pack(display, listed, dockRect));
    desktop.surfaces(map);
  }

  const timer = setInterval(publish, 450);
  const dockTimer = setInterval(refreshDock, 2500);
  refreshDock();
  publish();

  return {
    stop() {
      stopped = true;
      clearInterval(timer);
      clearInterval(dockTimer);
      if (child && !child.killed) child.kill();
    }
  };
}

function spawnWindows() {
  const source = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Collections.Generic;
public class QuietSurfaces {
  public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr hWnd, System.Text.StringBuilder lpClassName, int nMaxCount);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, System.Text.StringBuilder lpString, int nMaxCount);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
  static bool ready;
  public static string Snapshot() {
    if (!ready) { SetProcessDpiAwarenessContext(new IntPtr(-4)); ready = true; }
    var list = new List<string>();
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      int cloaked;
      if (DwmGetWindowAttribute(h, 14, out cloaked, 4) == 0 && cloaked != 0) return true;
      var cls = new System.Text.StringBuilder(128);
      GetClassName(h, cls, 128);
      string klass = cls.ToString();
      if (klass == "Progman" || klass == "WorkerW" || klass == "Shell_TrayWnd" || klass == "Shell_SecondaryTrayWnd") return true;
      var title = new System.Text.StringBuilder(80);
      GetWindowText(h, title, 80);
      string name = title.ToString();
      if (name == "QuietOverlay" || name == "栖景桌面") return true;
      RECT r;
      if (!GetWindowRect(h, out r)) return true;
      int w = r.Right - r.Left, hgt = r.Bottom - r.Top;
      if (w < 160 || hgt < 80 || w > 8000 || hgt > 5000) return true;
      list.Add("{\\"x\\":" + r.Left + ",\\"y\\":" + r.Top + ",\\"w\\":" + w + ",\\"h\\":" + hgt + "}");
      return true;
    }, IntPtr.Zero);
    return "[" + string.Join(",", list) + "]";
  }
}
"@
while ($true) {
  [QuietSurfaces]::Snapshot()
  Start-Sleep -Milliseconds 450
}
`;
  return spawn('powershell.exe', ['-NoProfile', '-Command', source], {stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true});
}

module.exports = {dockFromWorkArea, parseDock, sideOf, localDock, clipWindow, dipWindows, assignWindows, usableWindow, pack, watch};
