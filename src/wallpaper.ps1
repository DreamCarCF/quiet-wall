$ErrorActionPreference = 'Stop'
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

public static class QuietWall {
  static string Escape(string value) {
    return value.Replace("\\", "\\\\").Replace("\"", "\\\"");
  }
  static IQuietDesktop Create() {
    return (IQuietDesktop)new QuietDesktopCom();
  }
  public static string List() {
    IQuietDesktop wall = Create();
    uint count = wall.GetMonitorDevicePathCount();
    List<string> parts = new List<string>();
    for (uint i = 0; i < count; i++) {
      string id = wall.GetMonitorDevicePathAt(i);
      QuietRect rect = wall.GetMonitorRECT(id);
      parts.Add("{\"id\":\"" + Escape(id) + "\",\"left\":" + rect.Left + ",\"top\":" + rect.Top + ",\"right\":" + rect.Right + ",\"bottom\":" + rect.Bottom + "}");
    }
    return "[" + string.Join(",", parts) + "]";
  }
  public static void Apply(string monitorId, string imagePath) {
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
[QuietWall]::Apply($env:QUIET_MONITOR, $env:QUIET_IMAGE)
