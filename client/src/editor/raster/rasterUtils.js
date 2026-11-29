export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function getImagePointFromClient(canvas, clientX, clientY) {
  if (!canvas) return null;
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;

  const x = (clientX - rect.left) * (canvas.width / rect.width);
  const y = (clientY - rect.top) * (canvas.height / rect.height);

  return {
    x: Math.max(0, Math.min(canvas.width, x)),
    y: Math.max(0, Math.min(canvas.height, y)),
  };
}

export function clampCropToImage(crop, imageInfo) {
  if (!imageInfo) return crop;
  const x = Math.max(0, Math.min(crop.x, Math.max(0, imageInfo.width - 1)));
  const y = Math.max(0, Math.min(crop.y, Math.max(0, imageInfo.height - 1)));
  const width = Math.max(1, Math.min(crop.width, imageInfo.width - x));
  const height = Math.max(1, Math.min(crop.height, imageInfo.height - y));
  return { x, y, width, height };
}

export function validateCrop(crop, imageInfo) {
  if (!imageInfo) return 'Изображение не загружено.';

  const { x, y, width, height } = crop;
  if (![x, y, width, height].every((value) => Number.isInteger(value))) {
    return 'Координаты X, Y и размер W, H должны быть целыми числами.';
  }
  if (x < 0 || y < 0) {
    return 'Координаты X и Y не могут быть отрицательными.';
  }
  if (width <= 0 || height <= 0) {
    return 'Ширина и высота должны быть больше нуля.';
  }
  if (x >= imageInfo.width || y >= imageInfo.height) {
    return 'Координаты выходят за границы изображения.';
  }
  if (x + width > imageInfo.width || y + height > imageInfo.height) {
    return `Область обрезки выходит за границы изображения (${imageInfo.width}×${imageInfo.height}).`;
  }
  return null;
}
