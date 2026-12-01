// Автоматическое уменьшение слишком больших изображений при загрузке.
//
// Браузеры ограничивают максимальный размер canvas (по стороне и по площади).
// Если загрузить, например, 12000×9000 и сразу создать рабочий холст 9×,
// canvas становится пустым/белым. Поэтому крупные изображения сразу
// пересэмплируются в безопасные пределы с сохранением пропорций.

export const MAX_SOURCE_DIMENSION = 4096;
export const MAX_SOURCE_PIXELS = 12_000_000;

export function getAutoScaleSize(width, height) {
  const w = Math.max(1, Math.floor(Number(width) || 0));
  const h = Math.max(1, Math.floor(Number(height) || 0));

  const byDimension = Math.min(1, MAX_SOURCE_DIMENSION / Math.max(w, h));
  const byPixels = Math.min(1, Math.sqrt(MAX_SOURCE_PIXELS / (w * h)));
  const scale = Math.min(byDimension, byPixels);

  if (scale >= 1) {
    return { width: w, height: h, scale: 1, scaled: false };
  }

  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
    scale,
    scaled: true,
  };
}

export function createScaledSource(img) {
  const originalWidth = Math.floor(Number(img?.naturalWidth || img?.width) || 0);
  const originalHeight = Math.floor(Number(img?.naturalHeight || img?.height) || 0);

  if (!originalWidth || !originalHeight) {
    throw new Error('Не удалось определить размер изображения.');
  }

  const target = getAutoScaleSize(originalWidth, originalHeight);
  const canvas = document.createElement('canvas');
  canvas.width = target.width;
  canvas.height = target.height;

  const ctx = canvas.getContext('2d', { alpha: true, willReadFrequently: true });
  if (!ctx) {
    throw new Error('Не удалось подготовить изображение в браузере.');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, target.width, target.height);

  return {
    canvas,
    originalWidth,
    originalHeight,
    width: target.width,
    height: target.height,
    scale: target.scale,
    scaled: target.scaled,
  };
}

export function describeAutoScale(info) {
  if (!info) return '';
  if (!info.scaled) return `${info.width}×${info.height}`;
  return `${info.width}×${info.height} (уменьшено с ${info.originalWidth}×${info.originalHeight})`;
}
