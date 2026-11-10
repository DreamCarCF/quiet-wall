const {test} = require('node:test');
const assert = require('node:assert/strict');
const topics = require('../src/topics.js');
const fit = require('../src/fit.cjs');
const version = require('../src/version.cjs');
const screens = require('../src/screens.cjs');

test('categories stay unique and include the blind box', () => {
  const view = topics.view();
  assert.equal(new Set(view.map(item => item.id)).size, view.length);
  assert.equal(view.at(-1).id, '盲盒');
  assert.ok(view.length >= 10);
  for (const [id, query] of Object.entries(topics.queries)) assert.ok(query.length > 0 && id.length <= 20);
});

test('blind keyword is stable for a day and changes the next day', () => {
  const first = topics.blindFor(new Date(2026, 10, 10, 8, 30));
  const later = topics.blindFor(new Date(2026, 10, 10, 23, 59));
  const next = topics.blindFor(new Date(2026, 10, 11, 0, 1));
  assert.deepEqual(first, later);
  assert.notEqual(first.query, next.query);
  assert.equal(first.day, '2026-11-10');
  const seen = new Set();
  for (let i = 0; i < topics.pool.length; i += 1) {
    const item = topics.blindFor(new Date(2026, 0, 1 + i));
    assert.equal(seen.has(item.query), false);
    seen.add(item.query);
  }
});

test('cover crop fills the screen and stays inside the photo', () => {
  const wide = fit.coverCrop(4000, 2000, 1920, 1080);
  assert.equal(wide.y, 0);
  assert.ok(wide.x > 0);
  assert.equal(wide.x + wide.width <= 4000, true);
  const tall = fit.coverCrop(1000, 2000, 1920, 1080);
  assert.equal(tall.x, 0);
  assert.ok(tall.y > 0);
  assert.throws(() => fit.coverCrop(0, 10, 10, 10));
});

test('two monitors keep their own names and pixel sizes', () => {
  const monitors = [
    {id: 'A', left: 0, top: 0, right: 3840, bottom: 2160},
    {id: 'B', left: 1064, top: -1080, right: 2984, bottom: 0}
  ];
  const displays = [
    {id: 1, scaleFactor: 1.5, bounds: {x: 0, y: 0, width: 2560, height: 1440}},
    {id: 2, scaleFactor: 1, bounds: {x: 1064, y: -1080, width: 1920, height: 1080}}
  ];
  const listed = screens.describe(monitors, displays, 1);
  assert.equal(listed[0].label, '主屏幕');
  assert.equal(listed[0].width, 3840);
  assert.equal(listed[1].label, '屏幕 2');
  assert.equal(listed[1].height, 1080);
  assert.equal(listed[1].id, 'B');
});

test('update addresses stay on the download host', () => {
  assert.equal(version.isNewer('0.1.3', '0.1.2'), true);
  assert.equal(version.isNewer('0.1.2', '0.1.2'), false);
  assert.equal(version.isNewer('0.1.1', '0.1.2'), false);
  assert.equal(version.manifestURL(), 'https://wallpaper.fqsdtech.com/download/version.json');
  assert.match(version.installerURL('win32'), /Quiet-Wall-Windows-Setup\.exe$/);
  assert.throws(() => version.allowedDownload('https://evil.test/download/Quiet-Wall-Windows-Setup.exe', 'win32'));
  assert.throws(() => version.allowedDownload('https://wallpaper.fqsdtech.com/download/other.exe', 'win32'));
  assert.equal(version.allowedDownload('https://wallpaper.fqsdtech.com/download/Quiet-Wall-Mac.dmg', 'darwin'), 'https://wallpaper.fqsdtech.com/download/Quiet-Wall-Mac.dmg');
});
