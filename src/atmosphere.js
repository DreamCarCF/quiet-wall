(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QUIET_ATMOSPHERE = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const choices = [
    ['auto', '跟随天气', '按今天的阴晴雨雪自己换上'],
    ['off', '关闭', '窗面保持干净'],
    ['rain', '下雨', '雨落在程序坞和窗口边缘，积住不散'],
    ['snow', '下雪', '雪一层层积在程序坞和窗口上'],
    ['leaves', '落叶', '叶子落在窗口和程序坞上，会留下来'],
    ['christmas', '圣诞', '细雪积在桌面和窗口边上'],
    ['wind', '刮风', '风贴着整个桌面吹过去'],
    ['haze', '雾霾', '一层薄雾漫过整个桌面']
  ];
  const effects = choices.map(item => item[0]);

  function effectChoice(value) {
    if (!effects.includes(value)) throw Error('无效的特效');
    return value;
  }

  function label(id) {
    if (id === 'off') return '安静';
    const found = choices.find(item => item[0] === id);
    return found ? found[1] : '安静';
  }

  function describeCode(code) {
    const names = {
      0: '晴', 1: '大部晴朗', 2: '多云', 3: '阴',
      45: '有雾', 48: '雾凇',
      51: '小毛雨', 53: '毛毛雨', 55: '浓毛雨', 56: '冻毛雨', 57: '冻毛雨',
      61: '小雨', 63: '中雨', 65: '大雨', 66: '冻雨', 67: '冻雨',
      71: '小雪', 73: '中雪', 75: '大雪', 77: '雪粒',
      80: '小阵雨', 81: '阵雨', 82: '强阵雨',
      85: '小阵雪', 86: '阵雪',
      95: '雷雨', 96: '雷暴', 99: '雷暴'
    };
    return names[Number(code)] || '多云';
  }

  function cleanCity(value) {
    return String(value || '').replace(/[<>&]/g, '').trim().slice(0, 40);
  }

  function coords(lat, lon) {
    const a = Number(lat);
    const b = Number(lon);
    if (!Number.isFinite(a) || !Number.isFinite(b) || a < -90 || a > 90 || b < -180 || b > 180) return null;
    return {lat: Math.round(a * 100) / 100, lon: Math.round(b * 100) / 100};
  }

  function pin(value, hosts, protocols) {
    const url = new URL(value);
    if (!protocols.includes(url.protocol) || !hosts.includes(url.hostname) || url.username || url.password) throw Error('天气地址无效');
    if (url.port && !((url.protocol === 'https:' && url.port === '443') || (url.protocol === 'http:' && url.port === '80'))) throw Error('天气地址无效');
    return url.href;
  }

  function forecastURL(lat, lon) {
    const c = coords(lat, lon);
    if (!c) throw Error('天气位置无效');
    return pin(`https://api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lon}&current=temperature_2m,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1&wind_speed_unit=ms`, ['api.open-meteo.com'], ['https:']);
  }

  function suggestedEffect(weather, date) {
    const code = Number(weather && weather.code);
    const wind = Number(weather && weather.wind) || 0;
    const when = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
    const month = when.getMonth();
    const day = when.getDate();
    if ([71, 73, 75, 77, 85, 86].includes(code)) return 'snow';
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) return 'rain';
    if (code === 45 || code === 48) return 'haze';
    if (wind >= 9) return 'wind';
    if ((month === 11 && day >= 18) || (month === 0 && day <= 6)) return 'christmas';
    if (month >= 8 && month <= 10) return 'leaves';
    return 'off';
  }

  function skyQuery(code) {
    const c = Number(code);
    if ([71, 73, 75, 77, 85, 86].includes(c)) return 'snow landscape';
    if (c >= 95) return 'thunderstorm clouds';
    if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82)) return 'rain landscape';
    if (c === 45 || c === 48) return 'foggy landscape';
    if (c === 0) return 'clear blue sky landscape';
    if (c === 1) return 'sunny clouds landscape';
    if (c === 2 || c === 3) return 'overcast sky landscape';
    if (!Number.isFinite(c)) return '';
    return 'quiet sky landscape';
  }

  function skyTone(code) {
    const c = Number(code);
    if ([71, 73, 75, 77, 85, 86].includes(c)) return 'snow';
    if (c >= 95) return 'storm';
    if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82)) return 'rain';
    if (c === 45 || c === 48) return 'fog';
    if (c === 0 || c === 1) return 'clear';
    if (c === 2 || c === 3) return 'cloud';
    return '';
  }

  function resolve(choice, weather, date) {
    const picked = effects.includes(choice) ? choice : 'auto';
    if (picked !== 'auto') return picked;
    if (!weather || !weather.ok) return 'off';
    return suggestedEffect(weather, date || new Date());
  }

  function intensity(choice, weather, scene) {
    if (choice !== 'auto') return 1;
    const code = Number(weather && weather.code);
    if (!weather || !weather.ok || !Number.isFinite(code)) return 1;
    if (scene === 'rain' && (code === 65 || code === 82 || code >= 95)) return 1.4;
    if (scene === 'rain' && code >= 51 && code <= 56) return 0.72;
    if (scene === 'snow' && (code === 75 || code === 86)) return 1.35;
    if (scene === 'snow' && (code === 71 || code === 77)) return 0.75;
    return 1;
  }

  function pour(mass, amount, limit) {
    const next = Number(mass) + Number(amount);
    const cap = Number(limit);
    if (!Number.isFinite(next) || !Number.isFinite(cap) || cap <= 0) return {mass: 0, overflow: false};
    if (next < cap) return {mass: next, overflow: false};
    return {mass: cap * 0.22, overflow: true};
  }

  function finite(value, min, max) {
    const n = Number(value);
    if (!Number.isFinite(n) || n < min || n > max) return null;
    return n;
  }

  function parseForecast(data, place) {
    const current = data && data.current;
    const temp = finite(current && current.temperature_2m, -80, 60);
    const code = finite(current && current.weather_code, 0, 99);
    const wind = finite(current && current.wind_speed_10m, 0, 90);
    if (temp == null || code == null) throw Error('天气数据无效');
    const daily = data && data.daily;
    const low = finite(daily && daily.temperature_2m_min && daily.temperature_2m_min[0], -80, 60);
    const high = finite(daily && daily.temperature_2m_max && daily.temperature_2m_max[0], -80, 60);
    return {
      ok: true,
      city: cleanCity(place),
      temp: Math.round(temp),
      low: low == null ? null : Math.round(low),
      high: high == null ? null : Math.round(high),
      code: Math.round(code),
      wind: wind == null ? 0 : Math.round(wind * 10) / 10,
      text: describeCode(code)
    };
  }

  async function readJSON(url) {
    const res = await fetch(url, {redirect: 'manual', headers: {Accept: 'application/json'}, signal: AbortSignal.timeout(12000)});
    if (res.status !== 200) throw Error('暂时读不到天气');
    return res.json();
  }

  async function locate() {
    try {
      const data = await readJSON(pin('http://ip-api.com/json/?lang=zh-CN&fields=status,city,regionName,lat,lon', ['ip-api.com'], ['http:']));
      const c = data && data.status === 'success' ? coords(data.lat, data.lon) : null;
      if (c) return {city: cleanCity(data.city || data.regionName), ...c};
    } catch {}
    try {
      const data = await readJSON(pin('https://ipwho.is/', ['ipwho.is'], ['https:']));
      const c = data && data.success ? coords(data.latitude, data.longitude) : null;
      if (c) return {city: cleanCity(data.city || data.region), ...c};
    } catch {}
    throw Error('暂时读不到天气');
  }

  async function fetchWeather() {
    try {
      const place = await locate();
      const data = await readJSON(forecastURL(place.lat, place.lon));
      return parseForecast(data, place.city);
    } catch (error) {
      if (error && error.message === '天气数据无效') throw Error('暂时读不到天气');
      if (error && error.message === '暂时读不到天气') throw error;
      throw Error('暂时读不到天气');
    }
  }

  return {choices, effectChoice, label, describeCode, suggestedEffect, resolve, intensity, pour, parseForecast, forecastURL, fetchWeather, skyQuery, skyTone};
});
