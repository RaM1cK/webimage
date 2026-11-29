let uidCounter = 1;

export const SHAPE_TOOLS = new Set(['rect', 'ellipse', 'line', 'polyline', 'polygon', 'star', 'path', 'text']);

export const TOOL_SHORTCUTS = {
  KeyV: 'select',
  KeyR: 'rect',
  KeyE: 'ellipse',
  KeyL: 'line',
  KeyP: 'polygon',
  KeyO: 'polyline',
  KeyB: 'path',
  KeyS: 'star',
  KeyT: 'text',
};

export const EFFECT_TYPES = [
  { value: 'blur', label: 'Размытие' },
  { value: 'shadow', label: 'Тень' },
  { value: 'innerGlow', label: 'Внутреннее свечение' },
  { value: 'outerGlow', label: 'Внешнее свечение' },
  { value: 'emboss', label: 'Рельеф' },
  { value: 'invert', label: 'Инверсия' },
  { value: 'neon', label: 'Неон' },
  { value: 'chrome', label: 'Хром' },
  { value: 'smoke', label: 'Дым' },
];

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

export function escapeXml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const SVG_CAMEL_ATTRS = new Set([
  'attributeName', 'attributeType', 'baseFrequency', 'baseProfile', 'calcMode',
  'clipPathUnits', 'diffuseConstant', 'edgeMode', 'filterUnits', 'glyphRef',
  'gradientTransform', 'gradientUnits', 'kernelMatrix', 'kernelUnitLength',
  'keyPoints', 'keySplines', 'keyTimes', 'lengthAdjust', 'limitingConeAngle',
  'markerHeight', 'markerUnits', 'markerWidth', 'maskContentUnits', 'maskUnits',
  'numOctaves', 'pathLength', 'patternContentUnits', 'patternTransform',
  'patternUnits', 'preserveAlpha', 'preserveAspectRatio', 'primitiveUnits',
  'refX', 'refY', 'repeatCount', 'repeatDur', 'specularConstant',
  'specularExponent', 'spreadMethod', 'startOffset', 'stdDeviation',
  'stitchTiles', 'surfaceScale', 'systemLanguage', 'tableValues', 'targetX',
  'targetY', 'textLength', 'viewBox', 'viewTarget', 'xChannelSelector',
  'yChannelSelector', 'zoomAndPan',
]);

export function camelToKebab(name) {
  return String(name).replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
}

export function svgAttrName(name) {
  const value = String(name);
  if (value === 'textAlign') return 'text-anchor';
  if (SVG_CAMEL_ATTRS.has(value) || value.includes(':')) return value;
  return camelToKebab(value);
}

export function kebabToCamel(name) {
  return String(name).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
}

export function normalizeImportedAttrName(name) {
  return kebabToCamel(name);
}

export function attrsToMarkup(attrs = {}) {
  return Object.entries(attrs)
    .filter(([key, value]) => !['textPathHref', 'textPathStartOffset', 'animations'].includes(key))
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => `${svgAttrName(key)}="${escapeXml(value)}"`)
    .join(' ');
}

export function splitTopLevelCommaArgs(value) {
  const args = [];
  let depth = 0;
  let quote = '';
  let start = 0;

  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i];
    if (quote) {
      if (ch === '\\') { i += 1; continue; }
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === '(') { depth += 1; continue; }
    if (ch === ')') { depth = Math.max(0, depth - 1); continue; }
    if (ch === ',' && depth === 0) {
      args.push(value.slice(start, i).trim());
      start = i + 1;
    }
  }

  args.push(value.slice(start).trim());
  return args;
}

export function resolveCssColor(color) {
  if (typeof color !== 'string') return '';
  let value = color.trim();
  if (!value) return '';

  for (let i = 0; i < 4; i += 1) {
    const match = value.match(/^light-dark\((.*)\)$/is);
    if (!match) break;
    const args = splitTopLevelCommaArgs(match[1]);
    value = (args[0] || '').trim();
    if (!value) break;
  }

  return value;
}

export function cssColorToHex(color, fallback = '#808080') {
  const resolved = resolveCssColor(color);
  if (!resolved) return fallback;
  if (/^#[0-9a-f]{6}$/i.test(resolved)) return resolved.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(resolved)) {
    const [r, g, b] = resolved.slice(1).split('');
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }

  const rgbMatch = resolved.match(/^rgba?\(\s*([0-9.]+)[,\s]+([0-9.]+)[,\s]+([0-9.]+)(?:[,\s/]+([0-9.%]+))?\s*\)$/i);
  if (rgbMatch) {
    const toHex = (n) => Math.max(0, Math.min(255, Math.round(Number(n)))).toString(16).padStart(2, '0');
    return `#${toHex(rgbMatch[1])}${toHex(rgbMatch[2])}${toHex(rgbMatch[3])}`;
  }

  if (typeof document !== 'undefined') {
    try {
      const ctx = document.createElement('canvas').getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#000000';
        ctx.fillStyle = resolved;
        const computed = ctx.fillStyle;
        if (/^#[0-9a-f]{6}$/i.test(computed)) return computed.toLowerCase();
        const m = computed.match(/^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
        if (m) {
          const toHex = (n) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0');
          return `#${toHex(m[1])}${toHex(m[2])}${toHex(m[3])}`;
        }
      }
    } catch {
      // ignore
    }
  }

  return fallback;
}

export function replaceLightDarkColors(value) {
  if (typeof value !== 'string' || !value.toLowerCase().includes('light-dark(')) return value;
  let result = '';
  let i = 0;
  const needle = 'light-dark(';

  while (i < value.length) {
    const idx = value.toLowerCase().indexOf(needle, i);
    if (idx === -1) {
      result += value.slice(i);
      break;
    }

    result += value.slice(i, idx);
    let j = idx + needle.length;
    let depth = 1;
    let quote = '';

    while (j < value.length && depth > 0) {
      const ch = value[j];
      if (quote) {
        if (ch === '\\') j += 1;
        else if (ch === quote) quote = '';
        j += 1;
        continue;
      }
      if (ch === '"' || ch === "'") { quote = ch; j += 1; continue; }
      if (ch === '(') depth += 1;
      else if (ch === ')') depth -= 1;
      j += 1;
    }

    if (depth === 0) {
      const inner = value.slice(idx + needle.length, j - 1);
      const args = splitTopLevelCommaArgs(inner);
      result += (args[0] || '').trim();
      i = j;
    } else {
      result += value.slice(idx);
      break;
    }
  }

  return result;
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

function effectMarkup(effect, input, result) {
  const p = effect.params || {};
  const n = effect.id || result;
  switch (effect.type) {
    case 'blur':
      return `<feGaussianBlur in="${input}" stdDeviation="${p.stdDeviation ?? 3}" result="${result}"/>`;
    case 'shadow':
      return `<feGaussianBlur in="SourceAlpha" stdDeviation="${p.stdDeviation ?? 3}" result="${n}_blur"/>
<feOffset in="${n}_blur" dx="${p.dx ?? 4}" dy="${p.dy ?? 4}" result="${n}_off"/>
<feFlood flood-color="${escapeXml(p.color || '#000000')}" flood-opacity="${p.opacity ?? 0.5}" result="${n}_color"/>
<feComposite in="${n}_color" in2="${n}_off" operator="in" result="${n}_shadow"/>
<feMerge result="${result}"><feMergeNode in="${n}_shadow"/><feMergeNode in="${input}"/></feMerge>`;
    case 'outerGlow':
      return `<feGaussianBlur in="SourceAlpha" stdDeviation="${p.radius ?? 5}" result="${n}_blur"/>
<feFlood flood-color="${escapeXml(p.color || '#7ec8ff')}" flood-opacity="${p.opacity ?? 0.9}" result="${n}_color"/>
<feComposite in="${n}_color" in2="${n}_blur" operator="in" result="${n}_glow"/>
<feMerge result="${result}"><feMergeNode in="${n}_glow"/><feMergeNode in="${input}"/></feMerge>`;
    case 'innerGlow':
      return `<feGaussianBlur in="SourceAlpha" stdDeviation="${p.radius ?? 4}" result="${n}_blur"/>
<feComposite in="SourceAlpha" in2="${n}_blur" operator="out" result="${n}_mask"/>
<feFlood flood-color="${escapeXml(p.color || '#ffe27a')}" flood-opacity="${p.opacity ?? 0.9}" result="${n}_color"/>
<feComposite in="${n}_color" in2="${n}_mask" operator="in" result="${n}_glow"/>
<feMerge result="${result}"><feMergeNode in="${input}"/><feMergeNode in="${n}_glow"/></feMerge>`;
    case 'emboss':
      return `<feConvolveMatrix in="${input}" order="3" kernelMatrix="-2 -1 0 -1 1 1 0 1 2" divisor="1" bias="0" preserveAlpha="true" result="${result}"/>`;
    case 'invert':
      return `<feColorMatrix in="${input}" type="matrix" values="-1 0 0 0 1 0 -1 0 0 1 0 0 -1 0 1 0 0 0 1 0" result="${result}"/>`;
    case 'neon':
      return `<feGaussianBlur in="${input}" stdDeviation="${p.radius ?? 2}" result="${n}_b1"/>
<feGaussianBlur in="${input}" stdDeviation="${(Number(p.radius) || 2) * 3}" result="${n}_b2"/>
<feFlood flood-color="${escapeXml(p.color || '#39ff14')}" flood-opacity="0.9" result="${n}_color"/>
<feComposite in="${n}_color" in2="${n}_b2" operator="in" result="${n}_glow"/>
<feMerge result="${result}"><feMergeNode in="${n}_glow"/><feMergeNode in="${n}_b1"/><feMergeNode in="${input}"/></feMerge>`;
    case 'chrome':
      return `<feColorMatrix in="${input}" type="saturate" values="0" result="${n}_gray"/>
<feComponentTransfer in="${n}_gray" result="${result}"><feFuncR type="table" tableValues="0.15 0.85 0.45 0.95"/><feFuncG type="table" tableValues="0.2 0.9 0.5 1"/><feFuncB type="table" tableValues="0.25 1 0.6 1"/></feComponentTransfer>`;
    case 'smoke':
      return `<feTurbulence type="fractalNoise" baseFrequency="${p.frequency ?? 0.02}" numOctaves="3" seed="7" result="${n}_noise"/>
<feDisplacementMap in="${input}" in2="${n}_noise" scale="${p.scale ?? 12}" xChannelSelector="R" yChannelSelector="G" result="${n}_disp"/>
<feGaussianBlur in="${n}_disp" stdDeviation="1" result="${result}"/>`;
    default:
      return '';
  }
}

function defValue(def, key, fallback) {
  const value = def?.[key] ?? def?.attrs?.[key];
  return value === undefined || value === null || value === '' ? fallback : value;
}

function sanitizeDefMarkup(markup) {
  if (typeof markup !== 'string') return '';
  if (/<script|on\w+\s*=|javascript\s*:|<foreignObject/i.test(markup)) return '';
  return markup;
}

function stripDuplicateDefs(rawMarkup, ids) {
  if (!rawMarkup || !ids.size || typeof DOMParser === 'undefined') return rawMarkup;
  try {
    const doc = new DOMParser().parseFromString(`<defs xmlns="http://www.w3.org/2000/svg">${rawMarkup}</defs>`, 'image/svg+xml');
    if (doc.querySelector('parsererror')) return rawMarkup;
    const root = doc.documentElement;
    Array.from(root.querySelectorAll('[id]')).forEach((node) => {
      const tag = String(node.tagName || '').toLowerCase();
      if (['lineargradient', 'radialgradient', 'pattern', 'filter'].includes(tag) && ids.has(node.getAttribute('id'))) node.remove();
    });
    return Array.from(root.childNodes).map((node) => new XMLSerializer().serializeToString(node)).join('\n').trim();
  } catch {
    return rawMarkup;
  }
}

function filterAttrs(attrs = {}, extra = []) {
  const skip = new Set(['id', 'type', 'stops', 'children', 'href', 'kind', 'name', 'effects', 'primitives', 'attrs', 'transform', ...extra]);
  return Object.fromEntries(Object.entries(attrs).filter(([key, value]) => !skip.has(key) && value !== undefined && value !== null && value !== ''));
}

export function buildFilterMarkup(filter) {
  const id = filter?.id || 'filter';
  const effects = Array.isArray(filter?.effects) ? filter.effects : [];
  const primitives = Array.isArray(filter?.primitives) ? filter.primitives : [];
  const filterAttrMarkup = attrsToMarkup({
    x: filter?.x ?? filter?.attrs?.x ?? '-50%',
    y: filter?.y ?? filter?.attrs?.y ?? '-50%',
    width: filter?.width ?? filter?.attrs?.width ?? '200%',
    height: filter?.height ?? filter?.attrs?.height ?? '200%',
    filterUnits: filter?.filterUnits ?? filter?.attrs?.filterUnits,
    primitiveUnits: filter?.primitiveUnits ?? filter?.attrs?.primitiveUnits,
    colorInterpolationFilters: filter?.colorInterpolationFilters ?? filter?.attrs?.colorInterpolationFilters,
  });

  let body = '';
  if (effects.length) {
    let input = 'SourceGraphic';
    const parts = [];
    effects.forEach((effect, index) => {
      const result = index === effects.length - 1 ? 'result' : `step${index + 1}`;
      parts.push(effectMarkup({ ...effect, id }, input, result));
      input = result;
    });
    body = parts.join('\n');
  } else if (primitives.length) {
    body = primitives.map((primitive) => {
      const type = String(primitive?.type || '').replace(/[^a-zA-Z]/g, '');
      if (!/^fe[A-Za-z]+$/.test(type)) return '';
      const attrs = attrsToMarkup(primitive.attrs || {});
      return `<${type}${attrs ? ` ${attrs}` : ''} />`;
    }).filter(Boolean).join('\n');
  }

  if (!body) return '';
  return `<filter id="${escapeXml(id)}"${filterAttrMarkup ? ` ${filterAttrMarkup}` : ''}>\n${body}\n</filter>`;
}

export function buildGradientMarkup(gradient) {
  if (!gradient || !gradient.id) return '';
  const stops = (gradient.stops || []).map((stop) => {
    const color = stop.stopColor || stop.color || '#ffffff';
    const opacity = stop.stopOpacity ?? stop.opacity ?? 1;
    return `<stop offset="${escapeXml(stop.offset ?? '0%')}" stop-color="${escapeXml(color)}" stop-opacity="${escapeXml(opacity)}"/>`;
  }).join('');
  const gradientTransform = gradient.gradientTransform || gradient.attrs?.gradientTransform
    || (gradient.transform ? transformToSvgString(gradient.transform) : '');
  const common = attrsToMarkup({
    gradientUnits: defValue(gradient, 'gradientUnits', 'objectBoundingBox'),
    spreadMethod: defValue(gradient, 'spreadMethod', undefined),
    gradientTransform: gradientTransform || undefined,
    ...filterAttrs(gradient.attrs || {}, ['x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'fx', 'fy', 'gradientUnits', 'spreadMethod', 'gradientTransform']),
  });
  if (gradient.type === 'radial') {
    const cx = defValue(gradient, 'cx', 0.5);
    const cy = defValue(gradient, 'cy', 0.5);
    const r = defValue(gradient, 'r', 0.5);
    const fx = defValue(gradient, 'fx', cx);
    const fy = defValue(gradient, 'fy', cy);
    return `<radialGradient id="${escapeXml(gradient.id)}" cx="${escapeXml(cx)}" cy="${escapeXml(cy)}" r="${escapeXml(r)}" fx="${escapeXml(fx)}" fy="${escapeXml(fy)}"${common ? ` ${common}` : ''}>${stops}</radialGradient>`;
  }

  const x1 = defValue(gradient, 'x1', 0);
  const y1 = defValue(gradient, 'y1', 0);
  const x2 = defValue(gradient, 'x2', 1);
  const y2 = defValue(gradient, 'y2', 0);
  return `<linearGradient id="${escapeXml(gradient.id)}" x1="${escapeXml(x1)}" y1="${escapeXml(y1)}" x2="${escapeXml(x2)}" y2="${escapeXml(y2)}"${common ? ` ${common}` : ''}>${stops}</linearGradient>`;
}



export function buildDefsMarkup(canvas) {
  const defs = canvas.defs || {};
  const structuredIds = new Set([
    ...(defs.gradients || []).map((item) => item?.id),
    ...(defs.filters || []).map((item) => item?.id),
  ].filter(Boolean));
  const parts = [];

  (defs.raw || []).forEach((markup) => {
    const safe = sanitizeDefMarkup(markup);
    const stripped = stripDuplicateDefs(safe, structuredIds);
    if (stripped) parts.push(stripped);
  });
  (defs.gradients || []).forEach((gradient) => parts.push(buildGradientMarkup(gradient)));
  (defs.filters || []).forEach((filter) => parts.push(buildFilterMarkup(filter)));
  (canvas.elements || []).forEach((element) => {
    if (Array.isArray(element.effects) && element.effects.length) {
      parts.push(buildFilterMarkup({ id: `fx_${element.id}`, effects: element.effects }));
    }
  });
  return parts.filter(Boolean).join('\n');
}

export function createShapeElement(canvasObj, tool, x, y) {
  const layer = canvasObj.activeLayerId || canvasObj.layers[0]?.id || 'layer_1';
  const common = {
    stroke: '#d4d4d4',
    strokeWidth: 2,
    fill: tool === 'line' || tool === 'polyline' || tool === 'path' ? 'none' : 'rgba(90,90,90,0.25)',
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  };

  const transform = { ...normalizeTransform(), originX: x, originY: y };

  switch (tool) {
    case 'rect':
      return canvasObj.addElement({ type: 'rect', layer, attrs: { ...common, x, y, width: 1, height: 1, rx: 0, ry: 0 }, transform });
    case 'ellipse':
      return canvasObj.addElement({ type: 'ellipse', layer, attrs: { ...common, cx: x, cy: y, rx: 1, ry: 1 }, transform });
    case 'line':
      return canvasObj.addElement({ type: 'line', layer, attrs: { ...common, fill: 'none', x1: x, y1: y, x2: x, y2: y }, transform });
    case 'polyline':
      return canvasObj.addElement({ type: 'polyline', layer, attrs: { ...common, points: `${x},${y}` }, transform });
    case 'polygon':
      return canvasObj.addElement({ type: 'polygon', layer, attrs: { ...common, points: `${x},${y}` }, transform });
    case 'star':
      return canvasObj.addElement({ type: 'star', layer, attrs: { ...common, points: starPoints(x, y, 5, 1, 0.5), cx: x, cy: y }, transform });
    case 'path':
      return canvasObj.addElement({ type: 'path', layer, attrs: { ...common, d: `M ${x} ${y}` }, transform });
    case 'text': {
      const text = prompt('Введите текст', 'Текст');
      if (text == null) return null;
      return canvasObj.addElement({
        type: 'text',
        layer,
        attrs: { ...common, fill: '#d4d4d4', stroke: 'none', x, y, fontSize: 24, fontFamily: 'Roboto', textAlign: 'start', letterSpacing: 0 },
        transform,
        text: text || 'Текст',
      });
    }
    default:
      return null;
  }
}

export function updateShapeDuringDraw(canvasObj, elementId, tool, startPoint, currentPoint) {
  const dx = currentPoint.x - startPoint.x;
  const dy = currentPoint.y - startPoint.y;

  if (tool === 'rect') {
    canvasObj.updateElement(elementId, {
      attrs: { x: Math.min(startPoint.x, currentPoint.x), y: Math.min(startPoint.y, currentPoint.y), width: Math.abs(dx), height: Math.abs(dy) },
      transform: { originX: (startPoint.x + currentPoint.x) / 2, originY: (startPoint.y + currentPoint.y) / 2 },
    });
    return;
  }

  if (tool === 'ellipse') {
    canvasObj.updateElement(elementId, {
      attrs: { cx: (startPoint.x + currentPoint.x) / 2, cy: (startPoint.y + currentPoint.y) / 2, rx: Math.abs(dx) / 2, ry: Math.abs(dy) / 2 },
      transform: { originX: (startPoint.x + currentPoint.x) / 2, originY: (startPoint.y + currentPoint.y) / 2 },
    });
    return;
  }

  if (tool === 'line') {
    canvasObj.updateElement(elementId, { attrs: { x2: currentPoint.x, y2: currentPoint.y } });
    return;
  }

  if (tool === 'star') {
    const radius = Math.max(5, Math.sqrt(dx * dx + dy * dy));
    canvasObj.updateElement(elementId, {
      attrs: { points: starPoints(startPoint.x, startPoint.y, 5, radius, radius / 2), cx: startPoint.x, cy: startPoint.y },
      transform: { originX: startPoint.x, originY: startPoint.y },
    });
    return;
  }

  if (tool === 'path') {
    const cx = startPoint.x + dx * 0.5;
    const cy = startPoint.y - dy * 0.35;
    canvasObj.updateElement(elementId, {
      attrs: { d: `M ${round(startPoint.x)} ${round(startPoint.y)} Q ${round(cx)} ${round(cy)} ${round(currentPoint.x)} ${round(currentPoint.y)}` },
    });
    return;
  }

  if (tool === 'polyline' || tool === 'polygon') {
    const points = `${startPoint.x},${startPoint.y} ${startPoint.x + dx},${startPoint.y} ${currentPoint.x},${currentPoint.y} ${startPoint.x},${startPoint.y + dy}`;
    canvasObj.updateElement(elementId, { attrs: { points } });
  }
}
