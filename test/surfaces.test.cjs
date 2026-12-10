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
