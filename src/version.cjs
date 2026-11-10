const HOST = 'wallpaper.fqsdtech.com';
const FILES = {
  win32: 'Quiet-Wall-Windows-Setup.exe',
  darwin: 'Quiet-Wall-Mac.dmg'
};

function parts(value) {
  const text = String(value || '');
  if (!/^\d+\.\d+\.\d+$/.test(text)) throw Error('版本号无效');
  return text.split('.').map(Number);
}

function isNewer(remote, local) {
  const next = parts(remote);
  const current = parts(local);
  for (let i = 0; i < 3; i += 1) {
    if (next[i] > current[i]) return true;
    if (next[i] < current[i]) return false;
  }
  return false;
}

function manifestURL() {
  return `https://${HOST}/download/version.json`;
}

function installerName(platform) {
  const name = FILES[platform];
  if (!name) throw Error('这个系统暂时不能在应用内更新');
  return name;
}

function installerURL(platform) {
  return `https://${HOST}/download/${installerName(platform)}`;
}

function allowedManifest(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.hostname !== HOST || url.username || url.password || (url.port && url.port !== '443')) throw Error('更新地址无效');
  if (url.pathname !== '/download/version.json') throw Error('更新地址无效');
  return url.href;
}

function allowedDownload(value, platform) {
  const url = new URL(value);
  const name = installerName(platform);
  if (url.protocol !== 'https:' || url.hostname !== HOST || url.username || url.password || (url.port && url.port !== '443')) throw Error('更新地址无效');
  if (url.pathname !== `/download/${name}`) throw Error('更新地址无效');
  return url.href;
}

module.exports = {isNewer, manifestURL, installerName, installerURL, allowedDownload, allowedManifest};
