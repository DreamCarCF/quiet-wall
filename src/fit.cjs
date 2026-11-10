function coverCrop(sourceWidth, sourceHeight, targetWidth, targetHeight) {
  const sw = Math.round(Number(sourceWidth));
  const sh = Math.round(Number(sourceHeight));
  const tw = Math.round(Number(targetWidth));
  const th = Math.round(Number(targetHeight));
  if (![sw, sh, tw, th].every(n => Number.isInteger(n) && n > 0 && n <= 16000)) throw Error('图片尺寸无效');
  const scale = Math.max(tw / sw, th / sh);
  let width = Math.round(tw / scale);
  let height = Math.round(th / scale);
  if (width > sw) width = sw;
  if (height > sh) height = sh;
  if (width < 1) width = 1;
  if (height < 1) height = 1;
  const x = Math.max(0, Math.min(sw - width, Math.round((sw - width) / 2)));
  const y = Math.max(0, Math.min(sh - height, Math.round((sh - height) / 2)));
  return {x, y, width, height, targetWidth: tw, targetHeight: th};
}

module.exports = {coverCrop};
