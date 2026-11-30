import cv from '@techstark/opencv-js';
import ToolStrategy from '../../core/ToolStrategy';
import { buildMaskPath, validateMaskCrop } from '../maskShapes';

export class InvalidMaskError extends Error {
  constructor(message) {
    super(`Неверные параметры маски: ${message}`);
    this.name = 'InvalidMaskError';
    this.code = 'INVALID_MASK_CROP';
  }
}

export default class MaskCropTool extends ToolStrategy {
  constructor() {
    super('maskCrop', 'mask', 'Вырезка по маске: сердце, круг, звезда (M)');
  }

  process(ctx, params = {}) {
    const src = ctx.canvas.getMat();
    if (!src) return;

    const request = {
      shape: params.shape ?? 'star',
      cx: params.cx ?? Math.floor(src.cols / 2),
      cy: params.cy ?? Math.floor(src.rows / 2),
      size: params.size ?? Math.min(src.cols, src.rows),
    };

    const error = validateMaskCrop(request, { width: src.cols, height: src.rows });
    if (error) throw new InvalidMaskError(error);

    // В этой сборке OpenCV.js нет cv.copyTo/cv.bitwise_and, поэтому маску
    // применяем через Canvas2D clip(), а обратно в cv.Mat читаем через cv.imread.
    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = src.cols;
    srcCanvas.height = src.rows;
    cv.imshow(srcCanvas, src);

    const outCanvas = document.createElement('canvas');
    outCanvas.width = src.cols;
    outCanvas.height = src.rows;
    const outContext = outCanvas.getContext('2d');
    outContext.clearRect(0, 0, src.cols, src.rows);
    outContext.save();
    outContext.clip(new Path2D(buildMaskPath(request.shape, request.cx, request.cy, request.size)));
    outContext.drawImage(srcCanvas, 0, 0);
    outContext.restore();

    ctx.canvas.setMat(cv.imread(outCanvas));
  }
}
