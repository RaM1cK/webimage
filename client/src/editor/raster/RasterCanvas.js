import cv from '@techstark/opencv-js';
import BaseCanvas from '../core/BaseCanvas';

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

function getFileType(file) {
  const mimeType = file.type?.toLowerCase().trim();
  if (mimeType) return mimeType;

  const extension = file.name?.split('.').pop()?.toLowerCase();
  return MIME_BY_EXTENSION[extension] || '';
}

export default class RasterCanvas extends BaseCanvas {
  constructor() {
    super('raster');
    this.src = null; // current cv.Mat
    this.imageElement = null;
    this.filename = 'image.png';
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
          const mat = cv.imread(img);
          this.replaceMat(mat);
          this.imageElement = img;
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

  loadFromImageElement(img) {
    this.replaceMat(cv.imread(img));
    this.imageElement = img;
    return this.src;
  }

  renderTo(canvasElement) {
    if (!canvasElement || !this.src) return;
    cv.imshow(canvasElement, this.src);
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

  toDataURL(type = 'image/png', quality) {
    if (!this.src) return null;
    const canvas = document.createElement('canvas');
    cv.imshow(canvas, this.src);
    if (type === 'image/jpeg') return canvas.toDataURL(type, quality ?? 0.92);
    return canvas.toDataURL(type);
  }

  exportDataURL(type = 'image/png', quality) {
    return this.toDataURL(type, quality);
  }

  exportBlob(type = 'image/png', quality = 0.92) {
    return new Promise((resolve) => {
      if (!this.src) {
        resolve(null);
        return;
      }
      const canvas = document.createElement('canvas');
      cv.imshow(canvas, this.src);
      canvas.toBlob((blob) => resolve(blob), type, quality);
    });
  }

  toBlob(type = 'image/png', quality = 0.92) {
    return this.exportBlob(type, quality);
  }

  destroy() {
    if (!this.src) return;
    try {
      this.src.delete();
    } catch (error) {
      console.warn('Failed to delete cv.Mat on destroy:', error);
    } finally {
      this.src = null;
    }
  }
}
