$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

[StructLayout(LayoutKind.Sequential)]
public struct QuietRect {
  public int Left;
  public int Top;
  public int Right;
  public int Bottom;
}

[ComImport]
[Guid("B92B56A9-8B55-4E14-9A89-0199BBB6F93B")]
[InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IQuietDesktop {
  void SetWallpaper([MarshalAs(UnmanagedType.LPWStr)] string monitorID, [MarshalAs(UnmanagedType.LPWStr)] string wallpaper);
  [return: MarshalAs(UnmanagedType.LPWStr)]
  string GetWallpaper([MarshalAs(UnmanagedType.LPWStr)] string monitorID);
  [return: MarshalAs(UnmanagedType.LPWStr)]
  string GetMonitorDevicePathAt(uint monitorIndex);
  uint GetMonitorDevicePathCount();
  QuietRect GetMonitorRECT([MarshalAs(UnmanagedType.LPWStr)] string monitorID);
  void SetBackgroundColor(uint color);
  uint GetBackgroundColor();
  void SetPosition(int position);
}

[ComImport]
[Guid("C2CF3110-460E-4fc1-B9D0-8A1C0C9CC4BD")]
public class QuietDesktopCom {}

[StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
public struct QuietMonitorInfo {
  public int Size;
  public QuietRect Monitor;
  public QuietRect Work;
  public uint Flags;
  [MarshalAs(UnmanagedType.ByValTStr, SizeConst=32)]
  public string Device;
}

[StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
public struct QuietDisplayDevice {
  public int Size;
  [MarshalAs(UnmanagedType.ByValTStr, SizeConst=32)]
  public string DeviceName;
  [MarshalAs(UnmanagedType.ByValTStr, SizeConst=128)]
  public string DeviceString;
  public uint StateFlags;
  [MarshalAs(UnmanagedType.ByValTStr, SizeConst=128)]
  public string DeviceID;
  [MarshalAs(UnmanagedType.ByValTStr, SizeConst=128)]
  public string DeviceKey;
}

public static class QuietWall {
  delegate bool QuietMonitorProc(IntPtr monitor, IntPtr dc, ref QuietRect rect, IntPtr data);
  [DllImport("user32.dll")]
  static extern bool EnumDisplayMonitors(IntPtr dc, IntPtr clip, QuietMonitorProc proc, IntPtr data);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)]
  static extern bool GetMonitorInfo(IntPtr monitor, ref QuietMonitorInfo info);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)]
  static extern bool EnumDisplayDevices(string device, uint number, ref QuietDisplayDevice info, uint flags);
  static QuietMonitorProc keptProc;
  static string Escape(string value) {
    return value.Replace("\\", "\\\\").Replace("\"", "\\\"");
  }
  static IQuietDesktop Create() {
    return (IQuietDesktop)new QuietDesktopCom();
  }
  static string Item(string id, QuietRect rect) {
    return "{\"id\":\"" + Escape(id) + "\",\"left\":" + rect.Left + ",\"top\":" + rect.Top + ",\"right\":" + rect.Right + ",\"bottom\":" + rect.Bottom + "}";
  }
  static string ListCom() {
    IQuietDesktop wall = Create();
    uint count = wall.GetMonitorDevicePathCount();
    List<string> parts = new List<string>();
    for (uint i = 0; i < count; i++) {
      string id = wall.GetMonitorDevicePathAt(i);
      if (string.IsNullOrEmpty(id)) continue;
      parts.Add(Item(id, wall.GetMonitorRECT(id)));
    }
    return parts.Count == 0 ? "" : "[" + string.Join(",", parts) + "]";
  }
  static string ListDisplays() {
    List<string> parts = new List<string>();
    keptProc = delegate(IntPtr monitor, IntPtr dc, ref QuietRect rect, IntPtr data) {
      QuietMonitorInfo info = new QuietMonitorInfo();
      info.Size = Marshal.SizeOf(typeof(QuietMonitorInfo));
      if (!GetMonitorInfo(monitor, ref info) || string.IsNullOrEmpty(info.Device)) return true;
      QuietDisplayDevice device = new QuietDisplayDevice();
      device.Size = Marshal.SizeOf(typeof(QuietDisplayDevice));
      if (!EnumDisplayDevices(info.Device, 0, ref device, 1) || string.IsNullOrEmpty(device.DeviceID)) return true;
      parts.Add(Item(device.DeviceID, info.Monitor));
      return true;
    };
    if (!EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, keptProc, IntPtr.Zero) || parts.Count == 0) throw new System.InvalidOperationException("没有找到屏幕");
    return "[" + string.Join(",", parts) + "]";
  }
  public static string List() {
    try {
      string com = ListCom();
      if (!string.IsNullOrEmpty(com)) return com;
    } catch {}
    return ListDisplays();
  }
  public static void Apply(string monitorId, string imagePath) {
    if (!string.IsNullOrEmpty(monitorId) && !monitorId.StartsWith(@"\\?\")) throw new ArgumentException("monitor");
    IQuietDesktop wall = Create();
    wall.SetPosition(4);
    if (string.IsNullOrEmpty(monitorId)) wall.SetWallpaper(null, imagePath);
    else wall.SetWallpaper(monitorId, imagePath);
  }
  public static string Read(string monitorId) {
    IQuietDesktop wall = Create();
    if (string.IsNullOrEmpty(monitorId)) return wall.GetWallpaper(null) ?? "";
    return wall.GetWallpaper(monitorId) ?? "";
  }
}
'@

if ($env:QUIET_ACTION -eq 'list') {
  [QuietWall]::List()
  exit 0
}
if ($env:QUIET_ACTION -eq 'read') {
  [QuietWall]::Read($env:QUIET_MONITOR)
  exit 0
}
if (-not $env:QUIET_IMAGE) { throw 'missing image' }
function Convert-QuietBitmap([string]$imagePath) {
  if ($imagePath.EndsWith('.bmp')) { return $imagePath }
  $bmp = [IO.Path]::ChangeExtension($imagePath, '.bmp')
  $image = [System.Drawing.Image]::FromFile($imagePath)
  try { $image.Save($bmp, [System.Drawing.Imaging.ImageFormat]::Bmp) } finally { $image.Dispose() }
  return $bmp
}
$picture = Convert-QuietBitmap $env:QUIET_IMAGE
Set-ItemProperty -Path 'HKCU:\Control Panel\Desktop' -Name WallpaperStyle -Value '10'
Set-ItemProperty -Path 'HKCU:\Control Panel\Desktop' -Name TileWallpaper -Value '0'
[QuietWall]::Apply($env:QUIET_MONITOR, $picture)
