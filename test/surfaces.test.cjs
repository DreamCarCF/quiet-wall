const test = require('node:test');
const assert = require('node:assert/strict');
const surfaces = require('../src/surfaces.cjs');

test('a bottom taskbar becomes a dock the rain can land on', () => {
  const dock = surfaces.dockFromWorkArea(
    {x: 0, y: 0, width: 1920, height: 1080},
    {x: 0, y: 40, width: 1920, height: 1000}
  );
  assert.equal(dock.side, 'bottom');
  assert.equal(dock.y, 1040);
  assert.equal(dock.h, 40);
});

test('dock position text from the system is parsed', () => {
  assert.deepEqual(surfaces.parseDock('23, 905, 1424, 41'), {x: 23, y: 905, w: 1424, h: 41});
  assert.equal(surfaces.parseDock(''), null);
});

test('physical window rectangles become the same pixels the overlay uses', () => {
  const dipped = surfaces.dipWindows(
    [{x: 200, y: 100, w: 800, h: 600}],
    win => ({x: win.x / 2, y: win.y / 2, width: win.w / 2, height: win.h / 2})
  );
  assert.deepEqual(dipped, [{x: 100, y: 50, w: 400, h: 300}]);
  assert.deepEqual(surfaces.dipWindows([{x: 1, y: 2, w: 3, h: 4}], () => null), []);
});

test('a window on a differently scaled display keeps that display position', () => {
  const displays = [
    {id: 1, scaleFactor: 2.5, bounds: {x: 0, y: 0, width: 1536, height: 864}, workArea: {x: 0, y: 0, width: 1536, height: 816}},
    {id: 2, scaleFactor: 1.5, bounds: {x: 425, y: -720, width: 1281, height: 720}, workArea: {x: 425, y: -720, width: 1281, height: 720}}
  ];
  const physical = {
    1: {x: 0, y: 0, width: 3840, height: 2160},
    2: {x: 1064, y: -1080, width: 1922, height: 1080}
  };
  const placed = surfaces.assignWindows(displays, [
    {x: 1064, y: -1080, w: 1920, h: 1080, title: 'Mac'},
    {x: 1064, y: -1080, w: 1920, h: 1080, title: 'Mac again'},
    {x: 438, y: 150, w: 2400, h: 1651, title: 'Quiet'},
    {x: 0, y: -1080, w: 3840, h: 3240, cls: 'Progman'},
    {x: 0, y: 0, w: 3840, h: 2160, title: 'QuietOverlay'}
  ], display => physical[display.id]);
  assert.equal(placed.length, 2);
  const extended = placed.find(win => win.y < 0);
  const primary = placed.find(win => win.y >= 0);
  assert.ok(Math.abs(extended.x - 425) < 1);
  assert.ok(Math.abs(extended.y + 720) < 1);
  assert.ok(extended.w > 1200 && extended.h > 700);
  const packed = surfaces.pack(displays[1], [extended], null);
  assert.equal(packed.windows.length, 1);
  assert.ok(Math.abs(packed.windows[0].x) < 1);
  assert.ok(Math.abs(packed.windows[0].y) < 1);
  assert.ok(Math.abs(primary.x - 175.2) < 1);
  assert.ok(Math.abs(primary.y - 60) < 1);
});

test('windows are kept on their own display', () => {
  const display = {
    id: 1,
    bounds: {x: 0, y: 0, width: 1470, height: 956},
    workArea: {x: 0, y: 25, width: 1470, height: 880}
  };
  const packed = surfaces.pack(display, [
    {x: 40, y: 80, w: 900, h: 600},
    {x: -2000, y: -1000, w: 800, h: 600}
  ], null);
  assert.equal(packed.windows.length, 1);
  assert.equal(packed.windows[0].x, 40);
  assert.equal(packed.dock.side, 'bottom');
  assert.equal(packed.top, 25);
});
