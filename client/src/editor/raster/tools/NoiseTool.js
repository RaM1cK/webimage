import cv from '@techstark/opencv-js';
import ToolStrategy from '../../core/ToolStrategy';
import { ensureRgba, safeDelete } from './opencvUtils';

function applySaltAndPepper(mat, amount) {
  const data = mat.data;
  const channels = mat.channels();
  for (let i = 0; i < data.length; i += channels) {
    const rnd = Math.random();
    if (rnd < amount / 2) {
      data[i] = 0; data[i + 1] = 0; data[i + 2] = 0;
    } else if (rnd < amount) {
      data[i] = 255; data[i + 1] = 255; data[i + 2] = 255;
    }
  }
}

export default class NoiseTool extends ToolStrategy {
  constructor() {
    super('noise', 'noise', 'Шум');
  }

  process(ctx, params = {}) {
    const src = ensureRgba(ctx.canvas.getMat());
    if (!src) return;

    const type = params.type || 'gaussian';
    // mat_clone создаёт независимую копию (Mat.clone в этом сборке OpenCV.js делит память)
    const dst = src.mat_clone();

    try {
      if (type === 'gaussian') {
        const mean = Number(params.mean ?? 0);
        const stddev = Number(params.stddev ?? 20);

        // cv.randn ожидает mean/stddev как cv.Mat, а не числа
        const meanMat = new cv.Mat(1, 1, cv.CV_64FC1, new cv.Scalar(mean));
        const stddevMat = new cv.Mat(1, 1, cv.CV_64FC1, new cv.Scalar(stddev));

        // шум генерируем в 32-битном float, чтобы отрицательные значения не обрезались
        const noise = new cv.Mat(src.rows, src.cols, cv.CV_32FC4);
        cv.randn(noise, meanMat, stddevMat);

        // сохраняем исходный альфа-канал до изменений
        const srcData = src.data;
        const origAlpha = new Uint8Array(src.cols * src.rows);
        for (let p = 0, i = 3; i < srcData.length; i += 4, p++) origAlpha[p] = srcData[i];

        const srcFloat = new cv.Mat();
        src.convertTo(srcFloat, cv.CV_32FC4);
        cv.add(srcFloat, noise, srcFloat);
        srcFloat.convertTo(dst, src.type());

        // альфа-канал не должен меняться
        const dstData = dst.data;
        for (let p = 0, i = 3; i < dstData.length; i += 4, p++) dstData[i] = origAlpha[p];

        safeDelete(meanMat, stddevMat, noise, srcFloat);
      } else {
        applySaltAndPepper(dst, Number(params.amount ?? 0.02));
      }
      ctx.canvas.setMat(dst);
    } finally {
      safeDelete(src);
    }
  }
}
