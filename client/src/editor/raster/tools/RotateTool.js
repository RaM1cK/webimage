import cv from '@techstark/opencv-js';
import ToolStrategy from '../../core/ToolStrategy';
import { computeCanvasLayout } from '../canvasSizing';

function safeDelete(obj) {
  if (!obj || typeof obj.delete !== 'function') return;
  try { obj.delete(); } catch (e) { console.warn('Failed to delete OpenCV object:', e); }
}

// Габариты повёрнутого изображения и сдвиг, чтобы ничего не обрезалось.
function rotatedBounds(imgW, imgH, m) {
  const a = m[0]; const b = m[1]; const c = m[2]; const d = m[3]; const e = m[4]; const f = m[5];
  const pts = [[0, 0], [imgW, 0], [imgW, imgH], [0, imgH]];
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  for (const [x, y] of pts) {
    const px = a * x + b * y + c;
    const py = d * x + e * y + f;
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  }
  // EPS защищает от ошибок округления (например 100.00000000000001 -> не 101)
  const EPS = 1e-6;
  const snap = (n) => (Math.abs(n) < EPS ? 0 : n);
  const width = Math.max(1, Math.ceil((maxX - minX) - EPS));
  const height = Math.max(1, Math.ceil((maxY - minY) - EPS));
  return { width, height, dx: snap(-minX), dy: snap(-minY) };
}

export default class RotateTool extends ToolStrategy {
  constructor() {
    super('rotate', 'rotate', 'Поворот (R)');
  }

  process(ctx, params = {}) {
    const canvas = ctx.canvas;
    const src = canvas.getMat();
    if (!src) return;

    const angle = Number(params.angle || 0);
    const imgW = src.cols;
    const imgH = src.rows;

    // точка поворота (в координатах изображения); по умолчанию — центр
    const center = params.center || { x: imgW / 2, y: imgH / 2 };

    const currentLayout = canvas.getCanvasLayout
      ? canvas.getCanvasLayout()
      : { width: imgW, height: imgH, offsetX: 0, offsetY: 0 };

    const before = {
      imgW,
      imgH,
      offsetX: currentLayout.offsetX,
      offsetY: currentLayout.offsetY,
      canvasW: currentLayout.width,
      canvasH: currentLayout.height,
    };

    const matrix = cv.getRotationMatrix2D(new cv.Point(center.x, center.y), angle, 1);
    const dst = new cv.Mat();

    try {
      const m = matrix.data64F;
      // исходная матрица поворота + сдвиг под вывод, чтобы изображение не обрезалось
      const raw = [m[0], m[1], m[2], m[3], m[4], m[5]];
      const { width, height, dx, dy } = rotatedBounds(imgW, imgH, raw);
      m[2] += dx;
      m[5] += dy;

      cv.warpAffine(
        src, dst, matrix, new cv.Size(width, height),
        cv.INTER_LINEAR, cv.BORDER_CONSTANT, new cv.Scalar(),
      );

      canvas.setMat(dst);

      // Динамический холст: если координаты изображения изменились,
      // пересчитываем размер холста вокруг него.
      const changed =
        before.imgW !== dst.cols ||
        before.imgH !== dst.rows ||
        dx !== 0 ||
        dy !== 0;

      if (changed && canvas.setCanvasLayout) {
        canvas.setCanvasLayout(computeCanvasLayout(currentLayout, dst.cols, dst.rows));
      }
    } finally {
      safeDelete(matrix);
    }
  }
}
