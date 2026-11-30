import * as ImageTracerNS from 'imagetracerjs';

const ImageTracer = ImageTracerNS.default || ImageTracerNS;

let exportIdCounter = 1;

function nextExportId() {
  return `el_${Date.now()}_${exportIdCounter++}`;
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function parseSvgDimensions(svgMarkup) {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(String(svgMarkup), 'image/svg+xml');
    const svg = doc.querySelector('svg');
    if (!svg) return null;
    const width = parseFloat(svg.getAttribute('width'));
    const height = parseFloat(svg.getAttribute('height'));
    if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
      return { width, height };
    }
    const viewBox = svg.getAttribute('viewBox');
    if (viewBox) {
      const parts = viewBox.trim().split(/[\s,]+/).map(Number);
      if (parts.length === 4 && parts.every(Number.isFinite) && parts[2] > 0 && parts[3] > 0) {
        return { width: parts[2], height: parts[3] };
      }
    }
  } catch {
    // ignore parse errors, fall back to image dimensions
  }
  return null;
}

export function svgToBlob(svgMarkup, { background, scale = 2, format = 'image/png' } = {}) {
  const allowedFormats = ['image/png', 'image/jpeg', 'image/webp'];
  if (!allowedFormats.includes(format)) {
    return Promise.reject(new Error(`Unsupported format: ${format}. Use image/png, image/jpeg, or image/webp.`));
  }

  return new Promise((resolve, reject) => {
    const markup = String(svgMarkup ?? '');
    const svgBlob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.decoding = 'async';

    img.onload = () => {
      try {
        const parsed = parseSvgDimensions(markup);
        const baseWidth = parsed?.width || img.naturalWidth || img.width;
        const baseHeight = parsed?.height || img.naturalHeight || img.height;
        if (!baseWidth || !baseHeight) {
          URL.revokeObjectURL(url);
          reject(new Error('Unable to determine SVG dimensions for raster export'));
          return;
        }

        const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 2;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(baseWidth * safeScale));
        canvas.height = Math.max(1, Math.round(baseHeight * safeScale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          reject(new Error('Unable to create canvas context for raster export'));
          return;
        }

        if (background) {
          ctx.fillStyle = background;
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }

        ctx.setTransform(safeScale, 0, 0, safeScale, 0, 0);
        ctx.drawImage(img, 0, 0, baseWidth, baseHeight);

        canvas.toBlob((blob) => {
          URL.revokeObjectURL(url);
          if (!blob) {
            reject(new Error(`Failed to export raster image as ${format}`));
            return;
          }
          resolve(blob);
        }, format);
      } catch (error) {
        URL.revokeObjectURL(url);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to load SVG markup for raster export'));
    };

    img.src = url;
  });
}

export function exportProject(project, title = 'project') {
  const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
  downloadBlob(blob, `${title}.vdraw`);
}

export function exportSvg(svgMarkup, title = 'drawing') {
  const blob = new Blob([String(svgMarkup ?? '')], { type: 'image/svg+xml;charset=utf-8' });
  downloadBlob(blob, `${title}.svg`);
}

export async function exportRaster(svgMarkup, title = 'drawing', format = 'image/png', options = {}) {
  const blob = await svgToBlob(svgMarkup, { ...options, format });
  const ext = format === 'image/jpeg' ? 'jpg' : format === 'image/webp' ? 'webp' : 'png';
  downloadBlob(blob, `${title}.${ext}`);
}

export async function exportPdf(svgElement, title = 'drawing', { width, height, unit = 'pt' } = {}) {
  let jsPDFModule;
  let svg2pdfModule;
  try {
    [jsPDFModule, svg2pdfModule] = await Promise.all([import('jspdf'), import('svg2pdf.js')]);
  } catch (error) {
    throw new Error(`Failed to load PDF export dependencies (jspdf/svg2pdf.js): ${error?.message || error}`);
  }

  const jsPDF = jsPDFModule.jsPDF || jsPDFModule.default;
  const svg2pdf = svg2pdfModule.svg2pdf || svg2pdfModule.default || svg2pdfModule;
  if (typeof jsPDF !== 'function') {
    throw new Error('Failed to initialize jsPDF for PDF export');
  }
  if (typeof svg2pdf !== 'function') {
    throw new Error('Failed to initialize svg2pdf.js for PDF export');
  }

  const w = Number(width);
  const h = Number(height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    throw new Error('exportPdf requires valid width and height');
  }

  const toPt = (value) => {
    if (unit === 'mm') return value * 2.83465;
    if (unit === 'pt') return value;
    return value * 0.75; // px and default
  };

  const widthPt = toPt(w);
  const heightPt = toPt(h);
  const orientation = widthPt >= heightPt ? 'landscape' : 'portrait';
  const doc = new jsPDF({ orientation, unit: 'pt', format: [widthPt, heightPt] });

  await svg2pdf(svgElement, doc, { x: 0, y: 0, width: widthPt, height: heightPt });
  doc.save(`${title}.pdf`);
}

export function readImageFile(file) {
  return new Promise((resolve, reject) => {
    if (!file) {
      reject(new Error('No image file provided'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        resolve({
          dataUrl,
          width: img.naturalWidth || img.width,
          height: img.naturalHeight || img.height,
          name: file.name || 'image',
        });
      };
      img.onerror = () => reject(new Error('Failed to decode image file'));
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

function otsuThreshold(grayValues) {
  const hist = new Array(256).fill(0);
  for (let i = 0; i < grayValues.length; i += 1) hist[grayValues[i]] += 1;
  const total = grayValues.length || 1;
  let sum = 0;
  for (let t = 0; t < 256; t += 1) sum += t * hist[t];
  let sumB = 0;
  let wB = 0;
  let varMax = -1;
  let threshold = 128;
  for (let t = 0; t < 256; t += 1) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > varMax) {
      varMax = between;
      threshold = t;
    }
  }
  return threshold;
}

export async function traceRasterToElements(dataUrl, {
  threshold = 128,
  auto = true,
  minArea = 20,
  epsilon = 0.01,
  color = '#d4d4d4',
  layer,
} = {}) {
  console.info('[trace] loading image...');
  const img = await new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Не удалось загрузить изображение для трассировки'));
    image.src = dataUrl;
    if (image.complete && image.naturalWidth) resolve(image);
  });

  const maxDim = 1200;
  const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
  const w = Math.max(1, Math.round((img.width || 1) * scale));
  const h = Math.max(1, Math.round((img.height || 1) * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);

  const imageData = ctx.getImageData(0, 0, w, h);
  const { data } = imageData;
  const grayValues = new Uint8ClampedArray(w * h);
  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    const g = Math.round(data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114);
    grayValues[p] = g;
  }

  const thr = auto ? otsuThreshold(grayValues) : Math.max(0, Math.min(255, Number(threshold) || 0));
  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    const v = grayValues[p] >= thr ? 255 : 0;
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 255;
  }

  console.info('[trace] imagetracer start', { w, h, threshold: thr, auto, minArea, epsilon });
  await new Promise((resolve) => setTimeout(resolve, 20));

  const options = {
    ...ImageTracer.checkoptions({}),
    ltres: Math.max(0.1, Number(epsilon) * 100 || 1),
    qtres: Math.max(0.1, Number(epsilon) * 100 || 1),
    pathomit: Math.max(0, Number(minArea) || 0),
    numberofcolors: 2,
    colorsampling: 0,
    colorquantcycles: 1,
    blurradius: 0,
    blurdelta: 20,
    strokewidth: 0,
    scale: 1,
    roundcoords: 2,
    viewbox: false,
    desc: false,
  };

  const tracedata = ImageTracer.imagedataToTracedata(imageData, options);
  console.info('[trace] tracedata', {
    layers: tracedata.layers.length,
    palette: tracedata.palette,
    paths: tracedata.layers.map((l) => l.length),
  });
  const targetLayer = layer || 'layer_1';
  const elements = [];
  let contourIndex = 0;
  const dRegex = /d="([^"]+)"/;
  const fillRegex = /fill="([^"]+)"/;

  for (let li = 0; li < tracedata.layers.length; li += 1) {
    const layerPaths = tracedata.layers[li];
    const paletteColor = tracedata.palette[li];
    const fill = paletteColor ? `rgb(${paletteColor.r},${paletteColor.g},${paletteColor.b})` : (color || '#d4d4d4');
    const luminance = paletteColor ? (paletteColor.r * 0.299 + paletteColor.g * 0.587 + paletteColor.b * 0.114) : 0;
    // Для бинарной трассировки берём тёмные области как контуры
    if (luminance > 200) continue;

    for (let pi = 0; pi < layerPaths.length && contourIndex < 1500; pi += 1) {
      const pathStr = ImageTracer.svgpathstring(tracedata, li, pi, options);
      const d = pathStr.match(dRegex)?.[1];
      if (!d) continue;
      contourIndex += 1;
      elements.push({
        id: nextExportId(),
        type: 'path',
        layer: targetLayer,
        groupId: null,
        attrs: {
          d,
          fill: color || pathStr.match(fillRegex)?.[1] || fill,
          stroke: 'none',
          strokeWidth: 0,
        },
        transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotate: 0, skewX: 0, skewY: 0, originX: 0, originY: 0 },
        text: '',
        textPath: null,
        animations: [],
        visible: true,
        locked: false,
        name: `Контур ${contourIndex}`,
      });
    }
    if (contourIndex % 100 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
  }

  console.info('[trace] imagetracer done', { contours: contourIndex, threshold: thr });
  return elements;
}

export function createRasterImageElement(dataUrl, width, height, layer, name = 'Изображение', options = {}) {
  const w = Number(width) || 0;
  const h = Number(height) || 0;
  const fitW = Number(options.targetWidth) || w;
  const fitH = Number(options.targetHeight) || h;
  const scale = w > 0 && h > 0 ? Math.min(fitW / w, fitH / h, 1) : 1;
  const dw = w * scale;
  const dh = h * scale;
  const x = (fitW - dw) / 2;
  const y = (fitH - dh) / 2;
  return {
    id: nextExportId(),
    type: 'image',
    layer: layer || 'layer_1',
    groupId: null,
    attrs: {
      href: dataUrl,
      x,
      y,
      width: dw,
      height: dh,
      preserveAspectRatio: 'xMidYMid meet',
    },
    transform: {
      x: 0,
      y: 0,
      scaleX: 1,
      scaleY: 1,
      rotate: 0,
      skewX: 0,
      skewY: 0,
      originX: x + dw / 2,
      originY: y + dh / 2,
    },
    text: '',
    textPath: null,
    animations: [],
    visible: true,
    locked: false,
    name,
  };
}
