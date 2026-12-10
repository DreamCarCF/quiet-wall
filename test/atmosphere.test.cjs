const {test} = require('node:test');
const assert = require('node:assert/strict');
const atmosphere = require('../src/atmosphere.js');

test('effect names are limited to the tool list', () => {
  for (const name of ['auto', 'off', 'rain', 'snow', 'leaves', 'christmas', 'wind', 'haze']) assert.equal(atmosphere.effectChoice(name), name);
  for (const name of ['Rain', '', null, 1, 'thunder']) assert.throws(() => atmosphere.effectChoice(name));
});

test('weather codes choose a window effect', () => {
  const summer = new Date(2026, 6, 15);
  const autumn = new Date(2026, 9, 10);
  const christmas = new Date(2026, 11, 24);
  const earlyDecember = new Date(2026, 11, 10);
  assert.equal(atmosphere.suggestedEffect({code: 61, wind: 2}, summer), 'rain');
  assert.equal(atmosphere.suggestedEffect({code: 95, wind: 1}, autumn), 'rain');
  assert.equal(atmosphere.suggestedEffect({code: 73, wind: 8}, christmas), 'snow');
  assert.equal(atmosphere.suggestedEffect({code: 85, wind: 1}, summer), 'snow');
  assert.equal(atmosphere.suggestedEffect({code: 45, wind: 1}, summer), 'haze');
  assert.equal(atmosphere.suggestedEffect({code: 2, wind: 12}, summer), 'wind');
  assert.equal(atmosphere.suggestedEffect({code: 0, wind: 2}, christmas), 'christmas');
  assert.equal(atmosphere.suggestedEffect({code: 1, wind: 1}, autumn), 'leaves');
  assert.equal(atmosphere.suggestedEffect({code: 3, wind: 2.8}, earlyDecember), 'off');
  assert.equal(atmosphere.resolve('auto', {ok: false}, summer), 'off');
  assert.equal(atmosphere.resolve('snow', {ok: true, code: 61, wind: 1}, summer), 'snow');
  assert.equal(atmosphere.resolve('nope', {ok: true, code: 61, wind: 1}, summer), 'rain');
});

test('manual effects stay readable while auto follows how hard it is raining', () => {
  assert.equal(atmosphere.intensity('rain', {ok: true, code: 51}, 'rain'), 1);
  assert.equal(atmosphere.intensity('auto', {ok: true, code: 51}, 'rain'), 0.72);
  assert.equal(atmosphere.intensity('auto', {ok: true, code: 95}, 'rain'), 1.4);
  assert.equal(atmosphere.intensity('auto', {ok: true, code: 71}, 'snow'), 0.75);
  assert.equal(atmosphere.label('off'), '安静');
  assert.equal(atmosphere.label('rain'), '下雨');
});

test('a weather code picks a landscape search and a photo tone', () => {
  assert.equal(atmosphere.skyQuery(73), 'snow landscape');
  assert.equal(atmosphere.skyQuery(65), 'rain landscape');
  assert.equal(atmosphere.skyQuery(0), 'clear blue sky landscape');
  assert.equal(atmosphere.skyQuery(45), 'foggy landscape');
  assert.equal(atmosphere.skyTone(95), 'storm');
  assert.equal(atmosphere.skyTone(2), 'cloud');
  assert.equal(atmosphere.skyQuery('nope'), '');
});

test('a full ledge lets the next drop overflow', () => {
  assert.deepEqual(atmosphere.pour(0.4, 0.3, 1), {mass: 0.7, overflow: false});
  const full = atmosphere.pour(0.8, 0.3, 1);
  assert.equal(full.overflow, true);
  assert.ok(full.mass < 0.3);
  assert.deepEqual(atmosphere.pour('x', 1, 0), {mass: 0, overflow: false});
});

test('forecast parsing keeps a city and rejects broken payloads', () => {
  const parsed = atmosphere.parseForecast({
    current: {temperature_2m: 16.2, weather_code: 3, wind_speed_10m: 2.8},
    daily: {temperature_2m_min: [14.8], temperature_2m_max: [22.6]}
  }, '深<圳>');
  assert.equal(parsed.city, '深圳');
  assert.equal(parsed.temp, 16);
  assert.equal(parsed.low, 15);
  assert.equal(parsed.high, 23);
  assert.equal(parsed.text, '阴');
  assert.equal(parsed.wind, 2.8);
  assert.throws(() => atmosphere.parseForecast({}, '深圳'));
  assert.throws(() => atmosphere.parseForecast({current: {temperature_2m: 10, weather_code: 500}}, '深圳'));
});

test('forecast address stays on the weather service', () => {
  const url = new URL(atmosphere.forecastURL(22.5455, 114.0683));
  assert.equal(url.hostname, 'api.open-meteo.com');
  assert.equal(url.protocol, 'https:');
  assert.equal(url.searchParams.get('wind_speed_unit'), 'ms');
  assert.throws(() => atmosphere.forecastURL(120, 10));
});
