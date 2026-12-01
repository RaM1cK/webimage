import cv from '@techstark/opencv-js';
import BaseCanvas from '../core/BaseCanvas';
import { applyInitialCanvas } from './canvasSizing';
import { createScaledSource } from './imageAutoscale';

export const SUPPORTED_IMAGE_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/bmp',
  'image/gif',
];

const MIME_BY_EXTENSION = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  bmp: 'image/bmp',
  gif: 'image/gif',
};

export class UnsupportedImageFormatError extends Error {
  constructor(file) {
    super(`Неподдерживаемый формат файла "${file.name || 'без имени'}". Поддерживаются: PNG, JPEG, WebP, BMP, GIF.`);
    this.name = 'UnsupportedImageFormatError';
    this.code = 'UNSUPPORTED_IMAGE_FORMAT';
  }
}

export class ImageLoadError extends Error {
  constructor(message, cause) {
    super(message);
    this.name = 'ImageLoadError';
    this.code = 'IMAGE_LOAD_FAILED';
    if (cause) this.cause = cause;
  }
}

// Canvas.toBlob/toDataURL требуют MIME-тип ("image/jpeg"), а не "jpeg"/"png".
function normalizeImageMime(type) {
  const t = String(type || '').toLowerCase();
  if (t === 'image/jpeg' || t === 'jpeg' || t === 'jpg' || t === 'image/jpg') return 'image/jpeg';
  if (t === 'image/webp' || t === 'webp') return 'image/webp';
  if (t === 'image/png' || t === 'png') return 'image/png';
  // TIFF и прочее браузерный canvas не умеет кодировать — откатываемся на PNG.
  return 'image/png';
}

// Качество 0..1 (для JPEG/WebP); мусор/NaN -> 0.92.
function clampQuality(quality) {
  const q = Number(quality);
  if (!Number.isFinite(q)) return 0.92;
  return Math.max(0, Math.min(1, q));
}

function getFileType(file) {
  const mimeType = file.type?.toLowerCase().trim();
  if (mimeType) return mimeType;

  const extension = file.name?.split('.').pop()?.toLowerCase();
  return MIME_BY_EXTENSION[extension] || '';
}

export default class RasterCanvas extends BaseCanvas {
  constructor() {
    super('raster');
    this.src = null; // current cv.Mat (слой изображения)
    this.imageElement = null;
    this.filename = 'image.png';
    this.lastLoadInfo = null;
    // Растяжимый холст (только для растровых изображений):
    // { width, height, offsetX, offsetY } — размер холста и позиция изображения.
    this.canvasLayout = null;
  }

  loadFromFile(file) {
    if (!file) {
      return Promise.reject(new ImageLoadError('Файл не выбран.'));
    }

    if (!SUPPORTED_IMAGE_TYPES.includes(getFileType(file))) {
      return Promise.reject(new UnsupportedImageFormatError(file));
    }

    return new Promise((resolve, reject) => {
      let objectUrl;
      const cleanup = () => {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        objectUrl = null;
      };
      const fail = (message, cause) => {
        cleanup();
        reject(new ImageLoadError(message, cause));
      };

      try {
        objectUrl = URL.createObjectURL(file);
      } catch (error) {
        fail('Не удалось загрузить изображение: файл недоступен.', error);
        return;
      }

      const img = new Image();

      img.onload = () => {
        try {
          const prepared = createScaledSource(img);
          this.loadPreparedSource(prepared, true);
          this.filename = file.name || 'image.png';
          cleanup();
          resolve(this.src);
        } catch (error) {
          fail('Не удалось прочитать изображение. Убедитесь, что OpenCV готов и файл не повреждён.', error);
        }
      };

      img.onerror = (event) => {
        fail('Не удалось загрузить изображение. Проверьте файл и попробуйте снова.', event);
      };

      img.src = objectUrl;
    });
  }

  loadFromImageElement(img, shouldApplyInitialCanvas = true) {
    const prepared = createScaledSource(img);
    this.loadPreparedSource(prepared, shouldApplyInitialCanvas);
    return this.src;
  }

  loadPreparedSource(prepared, shouldApplyInitialCanvas = true) {
    const mat = cv.imread(prepared.canvas);
    if (!mat || !mat.cols || !mat.rows) {
      throw new Error('Не удалось прочитать изображение: пустой результат.');
    }

    this.replaceMat(mat);
    if (shouldApplyInitialCanvas) this.applyInitialCanvas();
    this.imageElement = prepared.canvas;
    this.lastLoadInfo = {
      originalWidth: prepared.originalWidth,
      originalHeight: prepared.originalHeight,
      width: prepared.width,
      height: prepared.height,
      scale: prepared.scale,
      scaled: prepared.scaled,
    };
  }

  getLastLoadInfo() {
    return this.lastLoadInfo ? { ...this.lastLoadInfo } : null;
  }

  renderTo(canvasElement) {
    if (!canvasElement || !this.src) return;
    const layout = this.getCanvasLayout();
    const imgW = this.src.cols;
    const imgH = this.src.rows;

    canvasElement.width = layout.width;
    canvasElement.height = layout.height;

    const ctx = canvasElement.getContext('2d');
    ctx.clearRect(0, 0, layout.width, layout.height);

    // прозрачный фон + слой изображения по центру/смещению
    const layer = document.createElement('canvas');
    layer.width = imgW;
    layer.height = imgH;
    cv.imshow(layer, this.src);
    ctx.drawImage(layer, layout.offsetX, layout.offsetY);
  }

  getMat() {
    return this.src;
  }

  setMat(mat) {
    this.replaceMat(mat);
  }

  replaceMat(mat) {
    if (this.src && this.src !== mat) {
      try {
        this.src.delete();
      } catch (error) {
        console.warn('Failed to delete previous cv.Mat:', error);
      }
    }
    this.src = mat;
  }

  cloneMat() {
    return this.src ? this.src.clone() : null;
  }

  // --- Динамический холст (только растр) ---

  getCanvasLayout() {
    if (this.canvasLayout) return this.canvasLayout;
    const width = this.src ? this.src.cols : 0;
    const height = this.src ? this.src.rows : 0;
    return { width, height, offsetX: 0, offsetY: 0 };
  }

  setCanvasLayout(layout) {
    this.canvasLayout = layout ? { ...layout } : null;
  }

  getCanvasSize() {
    const l = this.getCanvasLayout();
    return { width: l.width, height: l.height };
  }

  getImageRect() {
    const l = this.getCanvasLayout();
    return {
      x: l.offsetX,
      y: l.offsetY,
      width: this.src ? this.src.cols : 0,
      height: this.src ? this.src.rows : 0,
    };
  }

  // Начальный холст: 9x изображение, центр.
  applyInitialCanvas() {
    if (!this.src) return;
    this.canvasLayout = applyInitialCanvas(this.src.cols, this.src.rows);
  }

  // Сбросить холст к размеру изображения без отступов.
  resetCanvasToImage() {
    if (!this.src) { this.canvasLayout = null; return; }
    this.canvasLayout = { width: this.src.cols, height: this.src.rows, offsetX: 0, offsetY: 0 };
  }

  toDataURL(type = 'image/png', quality) {
    if (!this.src) return null;
    const canvas = document.createElement('canvas');
    cv.imshow(canvas, this.src);
    const mime = normalizeImageMime(type);
    if (mime === 'image/jpeg') return canvas.toDataURL(mime, clampQuality(quality ?? 0.92));
    if (mime === 'image/webp') return canvas.toDataURL(mime, clampQuality(quality ?? 0.92));
    return canvas.toDataURL(mime);
  }

  exportBlob(type = 'image/png', quality = 0.92) {
    return new Promise((resolve) => {
      if (!this.src) {
        resolve(null);
        return;
      }
      const canvas = document.createElement('canvas');
      cv.imshow(canvas, this.src);
      const mime = normalizeImageMime(type);
      const q = clampQuality(quality);
      canvas.toBlob((blob) => resolve(blob), mime, q);
    });
  }

  toBlob(type = 'image/png', quality = 0.92) {
    return this.exportBlob(type, quality);
  }

}
