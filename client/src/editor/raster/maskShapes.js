export const MASK_SHAPES = ['heart', 'circle', 'star'];

export const MASK_SHAPE_LABELS = {
  heart: 'Сердце',
  circle: 'Круг',
  star: 'Звезда',
};

function circlePoints(cx, cy, radius) {
  const points = [];
  const count = 64;
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2;
    points.push({ x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle) });
  }
  return points;
}

function starPoints(cx, cy, radius) {
  const points = [];
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 === 0 ? radius : radius * 0.45;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    points.push({ x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) });
  }
  return points;
}

function heartPoints(cx, cy, size) {
  const raw = [];
  const count = 120;
  for (let i = 0; i < count; i += 1) {
    const t = (i / count) * Math.PI * 2;
    const x = 16 * Math.sin(t) ** 3;
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    raw.push({ x, y });
  }

  const xs = raw.map((point) => point.x);
  const ys = raw.map((point) => point.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const scale = size / Math.max(maxX - minX, maxY - minY);
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;

  // Формула сердца задана в координатах с осью Y вверх, поэтому Y инвертируем.
  return raw.map((point) => ({
    x: cx + (point.x - midX) * scale,
    y: cy - (point.y - midY) * scale,
  }));
}

export function buildMaskPath(shape, cx, cy, size) {
  const radius = size / 2;
  let points;

  if (shape === 'circle') points = circlePoints(cx, cy, radius);
  else if (shape === 'star') points = starPoints(cx, cy, radius);
  else if (shape === 'heart') points = heartPoints(cx, cy, size);
  else return '';

  const path = points
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`)
    .join(' ');
  return `${path} Z`;
}

export function validateMaskCrop({ shape, cx, cy, size }, imageInfo) {
  if (!imageInfo) return 'Изображение не загружено.';
  if (!MASK_SHAPES.includes(shape)) return 'Выберите форму маски: сердце, круг или звезда.';
  if (![cx, cy, size].every((value) => Number.isInteger(value))) {
    return 'Координаты центра и размер маски должны быть целыми числами.';
  }
  if (size < 3) return 'Размер маски должен быть не менее 3 пикселей.';

  const half = size / 2;
  if (cx - half < 0 || cy - half < 0 || cx + half > imageInfo.width || cy + half > imageInfo.height) {
    return `Маска выходит за границы изображения (${imageInfo.width}×${imageInfo.height}).`;
  }
  return null;
}

export function getDefaultMaskParams(imageInfo) {
  const width = imageInfo?.width ?? 100;
  const height = imageInfo?.height ?? 100;
  const size = Math.max(3, Math.min(width, height));

  return {
    shape: 'star',
    cx: Math.floor(width / 2),
    cy: Math.floor(height / 2),
    size,
  };
}
