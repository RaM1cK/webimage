import cv from '@techstark/opencv-js';
import ToolStrategy from '../../core/ToolStrategy';
import { validateCrop } from '../rasterUtils';

export class InvalidCropError extends Error {
  constructor(message) {
    super(`Неверные координаты обрезки: ${message}`);
    this.name = 'InvalidCropError';
    this.code = 'INVALID_CROP_COORDINATES';
  }
}

export default class CropTool extends ToolStrategy {
  constructor() {
    super('crop', 'crop', 'Обрезка (C)');
  }

  process(ctx, params = {}) {
    const src = ctx.canvas.getMat();
    if (!src) return;

    const rect = {
      x: params.x ?? 0,
      y: params.y ?? 0,
      width: params.width ?? src.cols,
      height: params.height ?? src.rows,
    };

    const error = validateCrop(rect, { width: src.cols, height: src.rows });
    if (error) throw new InvalidCropError(error);

    const roi = src.roi(new cv.Rect(rect.x, rect.y, rect.width, rect.height));
    const dst = roi.clone();
    ctx.canvas.setMat(dst);
  }
}
