import Foundation
import CoreGraphics
import Darwin

setbuf(stdout, nil)

while true {
  autoreleasepool {
    let raw = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []
    var list: [[String: Double]] = []
    for item in raw {
      let layer = item[kCGWindowLayer as String] as? Int ?? 0
      if layer != 0 { continue }
      let name = item[kCGWindowName as String] as? String ?? ""
      if name == "栖景桌面" { continue }
      guard let bounds = item[kCGWindowBounds as String] as? [String: Any] else { continue }
      let x = bounds["X"] as? Double ?? 0
      let y = bounds["Y"] as? Double ?? 0
      let w = bounds["Width"] as? Double ?? 0
      let h = bounds["Height"] as? Double ?? 0
      if w < 160 || h < 80 { continue }
      list.append(["x": x, "y": y, "w": w, "h": h])
    }
    if let data = try? JSONSerialization.data(withJSONObject: list),
       let line = String(data: data, encoding: .utf8) {
      print(line)
      fflush(stdout)
    }
  }
  Thread.sleep(forTimeInterval: 0.4)
}
