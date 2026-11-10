function describe(monitors, displays, primaryId) {
  const sorted = monitors.slice().sort((a, b) => a.left - b.left || a.top - b.top);
  return sorted.map((monitor, index) => {
    const cx = (monitor.left + monitor.right) / 2;
    const cy = (monitor.top + monitor.bottom) / 2;
    const hit = (displays || []).find(display => {
      const scale = display.scaleFactor || 1;
      const left = display.bounds.x * scale;
      const top = display.bounds.y * scale;
      const right = left + display.bounds.width * scale;
      const bottom = top + display.bounds.height * scale;
      return cx >= left - 12 && cx <= right + 12 && cy >= top - 12 && cy <= bottom + 12;
    });
    const primary = hit ? hit.id === primaryId : index === 0;
    return {
      id: String(monitor.id),
      index: monitor.index || index + 1,
      label: primary ? '主屏幕' : `屏幕 ${index + 1}`,
      width: monitor.right - monitor.left,
      height: monitor.bottom - monitor.top,
      primary
    };
  });
}

function fromElectron(displays, primaryId) {
  const sorted = displays.slice().sort((a, b) => a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y);
  return describe(sorted.map((display, index) => {
    const scale = display.scaleFactor || 1;
    return {
      id: String(display.id),
      index: index + 1,
      left: Math.round(display.bounds.x * scale),
      top: Math.round(display.bounds.y * scale),
      right: Math.round((display.bounds.x + display.bounds.width) * scale),
      bottom: Math.round((display.bounds.y + display.bounds.height) * scale)
    };
  }), displays, primaryId);
}

module.exports = {describe, fromElectron};
