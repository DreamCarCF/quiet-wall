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

function clipWindow(bounds, win) {
  const x = win.x - bounds.x;
  const y = win.y - bounds.y;
  if (x + win.w < 0 || y + win.h < 0 || x > bounds.width || y > bounds.height) return null;
  if (win.w * win.h > bounds.width * bounds.height * 0.98 && y <= 2) return null;
  return {x, y, w: win.w, h: win.h};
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
    for (const display of screen.getAllDisplays()) map.set(display.id, pack(display, windows, dockRect));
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
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
  public static string Snapshot() {
    var list = new List<string>();
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      RECT r;
      if (!GetWindowRect(h, out r)) return true;
      int w = r.Right - r.Left, hgt = r.Bottom - r.Top;
      if (w < 160 || hgt < 80 || w > 6000 || hgt > 4000) return true;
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

module.exports = {dockFromWorkArea, parseDock, sideOf, localDock, clipWindow, pack, watch};
