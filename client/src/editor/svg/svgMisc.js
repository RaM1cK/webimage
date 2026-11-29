// Small, dependency-free helpers shared by SVG import/export code.

const SVG_NS = 'http://www.w3.org/2000/svg';

// SVG attributes that are camelCase in the markup itself (must not be converted to kebab-case).
const KEEP_CAMEL = new Set([
  'viewBox', 'preserveAspectRatio', 'gradientUnits', 'gradientTransform',
  'patternUnits', 'patternContentUnits', 'patternTransform', 'filterUnits',
  'primitiveUnits', 'baseFrequency', 'numOctaves', 'surfaceScale',
  'specularConstant', 'specularExponent', 'kernelMatrix', 'targetX', 'targetY',
  'edgeMode', 'stdDeviation', 'xChannelSelector', 'yChannelSelector',
  'zoomAndPan', 'lengthAdjust', 'glyphRef', 'systemLanguage',
  'requiredExtensions', 'requiredFeatures', 'clipPathUnits', 'maskUnits',
  'maskContentUnits', 'markerUnits', 'markerWidth', 'markerHeight', 'refX',
  'refY', 'spreadMethod', 'calcMode', 'keyTimes', 'keySplines',
  'attributeName', 'attributeType', 'repeatCount', 'repeatDur',
]);

const UNSAFE_VALUE_RE = /javascript\s*:|vbscript\s*:|data\s*:\s*text\/html|expression\s*\(|-moz-binding\s*:/i;

let idCounter = 0;

export function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function camelToKebab(name) {
  let value = String(name ?? '');
  if (value.includes(':')) return value;
  const ns = /^(xlink|xml|inkscape|sodipodi)([A-Z])(.*)$/.exec(value);
  if (ns) {
    value = `${ns[1]}:${ns[2].toLowerCase()}${ns[3]}`;
  } else if (!KEEP_CAMEL.has(value)) {
    value = value.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`);
  }
  return value.replace(/^-/, '');
}

export function kebabToCamel(name) {
  return String(name ?? '')
    .replace(/-([a-zA-Z])/g, (_, ch) => ch.toUpperCase())
    .replace(/:([a-zA-Z])/g, (_, ch) => ch.toUpperCase());
}

export function isSafeMarkupValue(value) {
  if (value === null || value === undefined) return false;
  if (typeof value === 'object') return true;
  return !UNSAFE_VALUE_RE.test(String(value));
}

function styleToString(style) {
  return Object.entries(style)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => `${camelToKebab(key)}: ${value}`)
    .join('; ');
}

export function attrsToMarkup(attrs = {}) {
  if (!attrs || typeof attrs !== 'object') return '';
  return Object.entries(attrs)
    .filter(([key, value]) => key && value !== undefined && value !== null && value !== '')
    .map(([key, value]) => {
      const text = typeof value === 'object' ? styleToString(value) : String(value);
      if (!isSafeMarkupValue(text)) return null;
      return `${camelToKebab(key)}="${escapeXml(text)}"`;
    })
    .filter(Boolean)
    .join(' ');
}

function finiteNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function formatNumber(value) {
  const rounded = Math.abs(value) < 1e-9 ? 0 : Number(value.toFixed(6));
  return String(rounded);
}

export function transformToSvgString(transform = {}) {
  const t = transform || {};
  const parts = [];

  const x = finiteNumber(t.x);
  const y = finiteNumber(t.y);
  if (x || y) parts.push(`translate(${formatNumber(x)} ${formatNumber(y)})`);

  const ox = finiteNumber(t.originX);
  const oy = finiteNumber(t.originY);
  const hasOrigin = !!(ox || oy);

  const sx = t.scaleX === undefined || t.scaleX === null || t.scaleX === '' ? 1 : finiteNumber(t.scaleX, 1);
  const sy = t.scaleY === undefined || t.scaleY === null || t.scaleY === '' ? 1 : finiteNumber(t.scaleY, 1);
  const rotate = finiteNumber(t.rotate);
  const skewX = finiteNumber(t.skewX);
  const skewY = finiteNumber(t.skewY);
  const matrix = isSafeMarkupValue(t.matrix) ? String(t.matrix).trim() : '';
  const hasOps = !!matrix || !!rotate || sx !== 1 || sy !== 1 || !!skewX || !!skewY;

  if (hasOps && hasOrigin) parts.push(`translate(${formatNumber(ox)} ${formatNumber(oy)})`);
  if (matrix) {
    parts.push(`matrix(${matrix})`);
  } else {
    if (rotate) parts.push(`rotate(${formatNumber(rotate)})`);
    if (sx !== 1 || sy !== 1) parts.push(`scale(${formatNumber(sx)} ${formatNumber(sy)})`);
    if (skewX) parts.push(`skewX(${formatNumber(skewX)})`);
    if (skewY) parts.push(`skewY(${formatNumber(skewY)})`);
  }
  if (hasOps && hasOrigin) parts.push(`translate(${formatNumber(-ox)} ${formatNumber(-oy)})`);

  return parts.join(' ');
}

function identityTransform() {
  return { x: 0, y: 0, scaleX: 1, scaleY: 1, rotate: 0, skewX: 0, skewY: 0, originX: 0, originY: 0 };
}

function multiplyMatrices(a, b) {
  const [a0, a1, a2, a3, a4, a5] = a;
  const [b0, b1, b2, b3, b4, b5] = b;
  return [
    a0 * b0 + a2 * b1,
    a1 * b0 + a3 * b1,
    a0 * b2 + a2 * b3,
    a1 * b2 + a3 * b3,
    a0 * b4 + a2 * b5 + a4,
    a1 * b4 + a3 * b5 + a5,
  ];
}

function operationMatrix(op) {
  const [first, second = 0, third = 0] = op.args;
  switch (op.name) {
    case 'translate': return [1, 0, 0, 1, first, second];
    case 'scale': return [first, 0, 0, op.args.length > 1 ? second : first, 0, 0];
    case 'rotate': {
      const radians = (first * Math.PI) / 180;
      const cos = Math.cos(radians);
      const sin = Math.sin(radians);
      const rotation = [cos, sin, -sin, cos, 0, 0];
      if (op.args.length < 3) return rotation;
      return multiplyMatrices(
        multiplyMatrices([1, 0, 0, 1, second, third], rotation),
        [1, 0, 0, 1, -second, -third]
      );
    }
    case 'skewx': return [1, 0, Math.tan((first * Math.PI) / 180), 1, 0, 0];
    case 'skewy': return [1, Math.tan((first * Math.PI) / 180), 0, 1, 0, 0];
    case 'matrix': return op.args.slice(0, 6);
    default: return [1, 0, 0, 1, 0, 0];
  }
}

function decomposeMatrix([a, b, c, d, e, f]) {
  let row0x = a;
  let row0y = b;
  let row1x = c;
  let row1y = d;

  let scaleX = Math.hypot(row0x, row0y) || 1;
  row0x /= scaleX;
  row0y /= scaleX;

  const shear = row0x * row1x + row0y * row1y;
  row1x -= shear * row0x;
  row1y -= shear * row0y;

  let scaleY = Math.hypot(row1x, row1y) || 1;
  row1x /= scaleY;
  row1y /= scaleY;

  if (row0x * row1y - row0y * row1x < 0) scaleX = -scaleX;

  const result = identityTransform();
  result.x = finiteNumber(e);
  result.y = finiteNumber(f);
  result.scaleX = finiteNumber(scaleX.toFixed(6), 1);
  result.scaleY = finiteNumber(scaleY.toFixed(6), 1);
  result.rotate = finiteNumber(((Math.atan2(row0y, row0x) * 180) / Math.PI).toFixed(6));
  result.skewX = finiteNumber(((Math.atan(shear) * 180) / Math.PI).toFixed(6));
  return result;
}

export function parseTransformString(value) {
  const result = identityTransform();
  if (typeof value !== 'string' || !value.trim()) return result;

  const operations = [];
  const pattern = /(translate|rotate|scale|skewX|skewY|matrix)\s*\(([^)]*)\)/gi;
  let match;
  while ((match = pattern.exec(value))) {
    const args = match[2]
      .split(/[\s,]+/)
      .filter(Boolean)
      .map((part) => Number(part));
    if (args.length && args.every(Number.isFinite)) {
      operations.push({ name: match[1].toLowerCase(), args });
    }
  }
  if (!operations.length) return result;

  let matrix = [1, 0, 0, 1, 0, 0];
  operations.forEach((op) => {
    matrix = multiplyMatrices(matrix, operationMatrix(op));
  });
  Object.assign(result, decomposeMatrix(matrix));

  // Keep an explicit rotation pivot (rotate(a, cx, cy)) when it can be represented
  // by the editor's origin-aware transform without changing the resulting matrix.
  const rotateOps = operations.filter((op) => op.name === 'rotate');
  const hasNonTranslate = operations.some((op) => ['scale', 'skewx', 'skewy', 'matrix'].includes(op.name));
  if (!hasNonTranslate && rotateOps.length === 1 && rotateOps[0].args.length >= 3) {
    const rotateOp = rotateOps[0];
    const pivotIndex = operations.indexOf(rotateOp);
    const nonZeroAfter = operations.slice(pivotIndex + 1).some((op) => op.args.some((arg) => arg !== 0));
    if (!nonZeroAfter) {
      const [angle, cx, cy] = rotateOp.args;
      const before = operations.slice(0, pivotIndex).filter((op) => op.name === 'translate');
      const tx = before.reduce((sum, op) => sum + op.args[0], 0);
      const ty = before.reduce((sum, op) => sum + (op.args[1] || 0), 0);
      Object.assign(result, identityTransform(), {
        x: finiteNumber(tx),
        y: finiteNumber(ty),
        rotate: finiteNumber(angle),
        originX: finiteNumber(cx),
        originY: finiteNumber(cy),
      });
    }
  }

  return result;
}

function readNumber(value) {
  const number = Number.parseFloat(value);
  return Number.isFinite(number) ? number : 0;
}

function readPoints(value) {
  const numbers = String(value || '')
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number)
    .filter(Number.isFinite);
  return numbers;
}

export function getElementCenter(element = {}) {
  const attrs = element.attrs || element;
  const num = (key) => readNumber(attrs[key]);
  let coords = [];

  switch (element.type) {
    case 'rect':
    case 'image':
      return { x: num('x') + num('width') / 2, y: num('y') + num('height') / 2 };
    case 'circle':
    case 'ellipse':
    case 'star':
      return { x: num('cx'), y: num('cy') };
    case 'line':
      return { x: (num('x1') + num('x2')) / 2, y: (num('y1') + num('y2')) / 2 };
    case 'polyline':
    case 'polygon':
      coords = readPoints(attrs.points);
      break;
    case 'path':
      coords = String(attrs.d || '')
        .match(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi)
        ?.map(Number)
        .filter(Number.isFinite) || [];
      break;
    case 'text':
      return { x: num('x'), y: num('y') };
    default:
      return { x: 0, y: 0 };
  }

  if (coords.length < 2) return { x: 0, y: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i + 1 < coords.length; i += 2) {
    minX = Math.min(minX, coords[i]);
    maxX = Math.max(maxX, coords[i]);
    minY = Math.min(minY, coords[i + 1]);
    maxY = Math.max(maxY, coords[i + 1]);
  }
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
}

export function colorToHex(value) {
  const color = String(value ?? '').trim();
  const short = /^#([0-9a-f]{3})$/i.exec(color);
  if (short) {
    return `#${short[1].split('').map((ch) => ch + ch).join('')}`;
  }
  if (/^#[0-9a-f]{6}$/i.test(color)) return color.toLowerCase();
  const rgb = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i.exec(color);
  if (rgb) {
    return `#${rgb.slice(1, 4).map((part) => Number(part).toString(16).padStart(2, '0')).join('')}`;
  }
  return null;
}

export function sanitizeMarkupString(markup) {
  return String(markup ?? '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<script\b[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(href|xlink:href|src|style|fill|stroke|filter)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, (full, name, rawValue) => {
      const value = rawValue.replace(/^['"]|['"]$/g, '');
      return isSafeMarkupValue(value) ? full : '';
    });
}

function idAttribute(def) {
  return def?.id ? ` id="${escapeXml(def.id)}"` : '';
}

export function buildGradientMarkup(gradientDef = {}) {
  const type = gradientDef.type === 'radial' ? 'radialGradient' : 'linearGradient';
  const attrs = attrsToMarkup(gradientDef.attrs || {});
  const stops = (Array.isArray(gradientDef.stops) ? gradientDef.stops : [])
    .map((stop) => {
      const color = stop.stopColor || stop.color || '#000000';
      const opacity = stop.stopOpacity ?? stop.opacity;
      const pieces = [
        `offset="${escapeXml(stop.offset ?? '0%')}"`,
        `stop-color="${escapeXml(color)}"`,
      ];
      if (opacity !== undefined && opacity !== null && opacity !== '') {
        pieces.push(`stop-opacity="${escapeXml(opacity)}"`);
      }
      return `<stop ${pieces.join(' ')} />`;
    })
    .join('\n');
  return `<${type}${idAttribute(gradientDef)}${attrs ? ` ${attrs}` : ''}>${stops ? `\n${stops}\n` : ''}</${type}>`;
}

export function buildPatternMarkup(patternDef = {}) {
  const attrs = attrsToMarkup(patternDef.attrs || {});
  const children = Array.isArray(patternDef.children)
    ? patternDef.children.map((child) => sanitizeMarkupString(child)).join('\n')
    : '';
  return `<pattern${idAttribute(patternDef)}${attrs ? ` ${attrs}` : ''}>${children ? `\n${children}\n` : ''}</pattern>`;
}

const EFFECT_PRIMITIVES = {
  blur: (effect) => ({
    type: 'feGaussianBlur',
    attrs: { stdDeviation: effect.stdDeviation ?? effect.value ?? 2 },
  }),
  shadow: (effect) => ({
    type: 'feDropShadow',
    attrs: {
      dx: effect.dx ?? 0,
      dy: effect.dy ?? 0,
      stdDeviation: effect.stdDeviation ?? 2,
      floodColor: effect.color ?? '#000000',
      floodOpacity: effect.opacity ?? 0.5,
    },
  }),
  colorMatrix: (effect) => ({
    type: 'feColorMatrix',
    attrs: { type: effect.mode || 'matrix', values: effect.values || '' },
  }),
};

export function buildFilterMarkup(filterDef = {}) {
  const attrs = attrsToMarkup(filterDef.attrs || {});
  let primitives = Array.isArray(filterDef.primitives) ? filterDef.primitives : [];
  if (!primitives.length && Array.isArray(filterDef.effects)) {
    primitives = filterDef.effects
      .map((effect) => {
        const factory = EFFECT_PRIMITIVES[effect?.type];
        return factory ? factory(effect) : null;
      })
      .filter(Boolean);
  }

  const body = primitives
    .filter((primitive) => /^fe[a-z]+$/i.test(String(primitive?.type || '')))
    .map((primitive) => `<${primitive.type} ${attrsToMarkup(primitive.attrs || {})} />`)
    .join('\n');
  return `<filter${idAttribute(filterDef)}${attrs ? ` ${attrs}` : ''}>${body ? `\n${body}\n` : ''}</filter>`;
}

export function createId(prefix = 'el', usedIds) {
  let id;
  do {
    id = `${prefix}_${Date.now().toString(36)}_${(idCounter++).toString(36)}`;
  } while (usedIds && usedIds.has(id));
  if (usedIds) usedIds.add(id);
  return id;
}

export { SVG_NS };
