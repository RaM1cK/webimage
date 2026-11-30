let uidCounter = 1;


export function createId(prefix = 'el') {
  uidCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${uidCounter.toString(36)}`;
}

export function starPoints(cx, cy, spikes, outerR, innerR) {
  let rot = (Math.PI / 2) * 3;
  const step = Math.PI / spikes;
  const points = [];

  for (let i = 0; i < spikes; i += 1) {
    points.push(`${cx + Math.cos(rot) * outerR},${cy + Math.sin(rot) * outerR}`);
    rot += step;
    points.push(`${cx + Math.cos(rot) * innerR},${cy + Math.sin(rot) * innerR}`);
    rot += step;
  }

  return points.join(' ');
}

export function shapeToPathD(element) {
  if (!element) return '';
  const attrs = element.attrs || {};
  const type = element.type;

  if (type === 'path') return String(attrs.d || '');

  if (type === 'line') {
    const x1 = Number(attrs.x1) || 0;
    const y1 = Number(attrs.y1) || 0;
    const x2 = Number(attrs.x2) || 0;
    const y2 = Number(attrs.y2) || 0;
    return `M ${x1} ${y1} L ${x2} ${y2}`;
  }

  if (type === 'polyline' || type === 'polygon' || type === 'star') {
    const nums = String(attrs.points || '').match(/-?\d*\.?\d+/g)?.map(Number) || [];
    if (nums.length < 4) return '';
    let d = `M ${nums[0]} ${nums[1]}`;
    for (let i = 2; i + 1 < nums.length; i += 2) d += ` L ${nums[i]} ${nums[i + 1]}`;
    if (type !== 'polyline') d += ' Z';
    return d;
  }

  if (type === 'ellipse' || type === 'circle') {
    const cx = Number(attrs.cx) || 0;
    const cy = Number(attrs.cy) || 0;
    const rx = Math.abs(Number(attrs.rx ?? attrs.r) || 0);
    const ry = Math.abs(Number(attrs.ry ?? attrs.r) || 0);
    if (!rx || !ry) return '';
    return `M ${cx - rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx - rx} ${cy}`;
  }

  if (type === 'rect') {
    const x = Number(attrs.x) || 0;
    const y = Number(attrs.y) || 0;
    const w = Math.abs(Number(attrs.width) || 0);
    const h = Math.abs(Number(attrs.height) || 0);
    if (!w || !h) return '';
    let rx = Math.abs(Number(attrs.rx) || 0);
    let ry = Math.abs(Number(attrs.ry) || 0);
    if (!rx && ry) rx = ry;
    if (!ry && rx) ry = rx;
    rx = Math.min(rx, w / 2);
    ry = Math.min(ry, h / 2);
    if (!rx && !ry) return `M ${x} ${y} H ${x + w} V ${y + h} H ${x} Z`;
    return `M ${x + rx} ${y} H ${x + w - rx} A ${rx} ${ry} 0 0 1 ${x + w} ${y + ry} V ${y + h - ry} A ${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h} H ${x + rx} A ${rx} ${ry} 0 0 1 ${x} ${y + h - ry} V ${y + ry} A ${rx} ${ry} 0 0 1 ${x + rx} ${y} Z`;
  }

  return '';
}

export function getSvgPoint(svg, clientX, clientY) {
  if (!svg) return { x: 0, y: 0 };
  const point = svg.createSVGPoint();
  point.x = clientX;
  point.y = clientY;
  const ctm = svg.getScreenCTM();
  if (!ctm) return { x: 0, y: 0 };
  const transformed = point.matrixTransform(ctm.inverse());
  return { x: transformed.x, y: transformed.y };
}

export function normalizeTransform(transform = {}) {
  return {
    x: Number(transform.x) || 0,
    y: Number(transform.y) || 0,
    scaleX: transform.scaleX == null ? 1 : Number(transform.scaleX),
    scaleY: transform.scaleY == null ? 1 : Number(transform.scaleY),
    rotate: Number(transform.rotate) || 0,
    skewX: Number(transform.skewX) || 0,
    skewY: Number(transform.skewY) || 0,
    originX: Number(transform.originX) || 0,
    originY: Number(transform.originY) || 0,
  };
}

export function transformToSvgString(transform = {}) {
  const t = normalizeTransform(transform);
  const parts = [];

  if (t.x || t.y) parts.push(`translate(${round(t.x)} ${round(t.y)})`);
  if (t.originX || t.originY) parts.push(`translate(${round(t.originX)} ${round(t.originY)})`);
  if (t.rotate) parts.push(`rotate(${round(t.rotate)})`);
  if (t.scaleX !== 1 || t.scaleY !== 1) parts.push(`scale(${round(t.scaleX)} ${round(t.scaleY)})`);
  if (t.skewX) parts.push(`skewX(${round(t.skewX)})`);
  if (t.skewY) parts.push(`skewY(${round(t.skewY)})`);
  if (t.originX || t.originY) parts.push(`translate(${round(-t.originX)} ${round(-t.originY)})`);

  return parts.join(' ') || undefined;
}

export function round(value, digits = 4) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * (10 ** digits)) / (10 ** digits);
}

export function getElementCenter(element) {
  const a = element.attrs || {};
  if (element.type === 'ellipse' || element.type === 'circle') {
    return { x: Number(a.cx) || 0, y: Number(a.cy) || 0 };
  }
  if (element.type === 'rect' || element.type === 'image') {
    return {
      x: (Number(a.x) || 0) + (Number(a.width) || 0) / 2,
      y: (Number(a.y) || 0) + (Number(a.height) || 0) / 2,
    };
  }
  if (element.type === 'line') {
    return { x: ((Number(a.x1) || 0) + (Number(a.x2) || 0)) / 2, y: ((Number(a.y1) || 0) + (Number(a.y2) || 0)) / 2 };
  }
  if (element.type === 'polyline' || element.type === 'polygon' || element.type === 'star') {
    const numbers = String(a.points || '').match(/-?\d*\.?\d+/g)?.map(Number) || [];
    if (!numbers.length) return { x: 0, y: 0 };
    let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity;
    for (let i = 0; i + 1 < numbers.length; i += 2) {
      minX = Math.min(minX, numbers[i]); maxX = Math.max(maxX, numbers[i]);
      minY = Math.min(minY, numbers[i + 1]); maxY = Math.max(maxY, numbers[i + 1]);
    }
    return { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
  }
  if (element.type === 'text') {
    return { x: Number(a.x) || 0, y: (Number(a.y) || 0) - (Number(a.fontSize) || 16) / 3 };
  }
  if (element.type === 'path') {
    const numbers = String(a.d || '').match(/-?\d*\.?\d+/g)?.map(Number) || [];
    if (!numbers.length) return { x: 0, y: 0 };
    let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity;
    for (let i = 0; i + 1 < numbers.length; i += 2) {
      minX = Math.min(minX, numbers[i]); maxX = Math.max(maxX, numbers[i]);
      minY = Math.min(minY, numbers[i + 1]); maxY = Math.max(maxY, numbers[i + 1]);
    }
    return { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
  }
  return { x: 0, y: 0 };
}
