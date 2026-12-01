// Чистая геометрия размера холста (только для растровых изображений).
//
// Требования:
//  - начальный холст в 9 раз больше изображения, изображение по центру;
//  - после поворота, если координаты изображения изменились, размер холста
//    меняется так, чтобы:
//      * изображение полностью помещалось (края не обрезались, зазор >= 0);
//      * зазор от краёв холста до изображения был меньше соответствующего
//        размера изображения (верх/низ < высота, лево/право < ширина);
//      * если текущий размер уже удовлетворяет условиям, он сохраняется.
//
// layout: { width, height, offsetX, offsetY } — размер холста и позиция
// изображения внутри него.

export const INITIAL_CANVAS_FACTOR = 9;

// Безопасные пределы рабочего canvas. Браузеры молча возвращают пустой
// (белый) canvas, если выйти за них. Ограничение по площади важнее,
// чем просто ограничение по стороне.
export const MAX_CANVAS_DIMENSION = 8192;
export const MAX_CANVAS_PIXELS = 16_000_000;

// Зазор при пересборке холста (доля размера изображения), строго < 1.
const REBUILD_MARGIN_RATIO = 0.5;

function clamp01(n) {
  return Math.max(0, Math.min(1, n));
}

function clampCanvasSize(width, height, minWidth, minHeight) {
  let w = Math.max(1, Math.round(width));
  let h = Math.max(1, Math.round(height));

  const byDimension = Math.min(1, MAX_CANVAS_DIMENSION / Math.max(w, h));
  const byPixels = Math.min(1, Math.sqrt(MAX_CANVAS_PIXELS / (w * h)));
  const scale = Math.min(byDimension, byPixels);

  if (scale < 1) {
    w = Math.max(minWidth, Math.round(w * scale));
    h = Math.max(minHeight, Math.round(h * scale));
  }

  return { width: w, height: h };
}

// Начальный холст: 9x изображение, центр. Для больших изображений
// размер ограничивается безопасными пределами canvas.
export function applyInitialCanvas(imgW, imgH) {
  const w = Math.max(1, Math.round(imgW));
  const h = Math.max(1, Math.round(imgH));
  const size = clampCanvasSize(
    w * INITIAL_CANVAS_FACTOR,
    h * INITIAL_CANVAS_FACTOR,
    w,
    h,
  );
  return {
    width: size.width,
    height: size.height,
    offsetX: Math.floor((size.width - w) / 2),
    offsetY: Math.floor((size.height - h) / 2),
  };
}

// Минимальный холст, при котором изображение центрировано и условия выполняются.
function rebuildCentered(imgW, imgH) {
  const w = Math.max(1, Math.round(imgW));
  const h = Math.max(1, Math.round(imgH));
  const marginX = Math.floor(clamp01(REBUILD_MARGIN_RATIO) * w); // 0 <= marginX < w
  const marginY = Math.floor(clamp01(REBUILD_MARGIN_RATIO) * h); // 0 <= marginY < h
  const size = clampCanvasSize(w + 2 * marginX, h + 2 * marginY, w, h);
  return {
    width: size.width,
    height: size.height,
    offsetX: Math.floor((size.width - w) / 2),
    offsetY: Math.floor((size.height - h) / 2),
  };
}

// Зазоры текущего холста относительно изображения.
export function canvasMargins(layout, imgW, imgH) {
  const left = layout.offsetX;
  const top = layout.offsetY;
  const right = layout.width - layout.offsetX - imgW;
  const bottom = layout.height - layout.offsetY - imgH;
  return { left, top, right, bottom };
}

// Удовлетворяет ли текущий холст условиям (no-crop + симметричный зазор < размер).
export function isCanvasLayoutSatisfied(layout, imgW, imgH) {
  if (!layout) return false;
  const { left, top, right, bottom } = canvasMargins(layout, imgW, imgH);
  const noCrop = left >= 0 && top >= 0 && right >= 0 && bottom >= 0;
  const symmetric = left < imgW && right < imgW && top < imgH && bottom < imgH;
  return noCrop && symmetric;
}

// Размер холста после изменения изображения.
// currentLayout — холст до изменения; imgW/imgH — новый размер изображения.
export function computeCanvasLayout(currentLayout, imgW, imgH) {
  const w = Math.max(1, Math.round(imgW));
  const h = Math.max(1, Math.round(imgH));

  // Текущий размер уже удовлетворяет условиям — оставляем как есть.
  if (isCanvasLayoutSatisfied(currentLayout, w, h)) return { ...currentLayout };

  return rebuildCentered(w, h);
}

// Изменились ли координаты/габариты изображения.
export function imageGeometryChanged(prev, next) {
  if (!prev || !next) return true;
  return (
    prev.imgW !== next.imgW ||
    prev.imgH !== next.imgH ||
    prev.offsetX !== next.offsetX ||
    prev.offsetY !== next.offsetY
  );
}
