import { SVG_NS, createId, isSafeMarkupValue, kebabToCamel } from '../svgMisc';
import { INKSCAPE_NS, NUMERIC_ATTRS, PX_PER_UNIT, SODIPODI_NS, STRIP_FROM_PREVIEW, UNSUPPORTED_MESSAGES, XLINK_NS } from './svgImportConstants';


export function localName(node) {
  return String(node?.localName || node?.nodeName || '').toLowerCase();
}

export function getAttribute(node, name) {
  if (!node || typeof node.getAttribute !== 'function') return '';
  const direct = node.getAttribute(name);
  if (direct !== null && direct !== undefined) return String(direct);
  if (name.startsWith('xlink:')) return node.getAttributeNS(XLINK_NS, name.slice(6)) || '';
  if (name.startsWith('inkscape:')) return node.getAttributeNS(INKSCAPE_NS, name.slice(9)) || '';
  if (name.startsWith('sodipodi:')) return node.getAttributeNS(SODIPODI_NS, name.slice(9)) || '';
  return '';
}

export function hasAttribute(node, name) {
  return !!node?.hasAttribute?.(name) || !!getAttribute(node, name);
}

export function allElements(root) {
  if (!root) return [];
  return [root, ...Array.from(root.getElementsByTagName?.('*') || [])];
}

export function findSvg(doc) {
  if (!doc) return null;
  if (doc.documentElement && localName(doc.documentElement) === 'svg') return doc.documentElement;
  return allElements(doc).find((node) => localName(node) === 'svg') || null;
}

export function descendants(node, name) {
  return Array.from(node.getElementsByTagName('*')).filter((child) => localName(child) === name);
}

export function addWarning(warnings, seen, message) {
  if (seen.has(message)) return;
  seen.add(message);
  warnings.push(message);
}

export function unsupportedMessage(tag) {
  return UNSUPPORTED_MESSAGES[tag] || `Элемент <${tag}> не поддерживается и пропущен`;
}

export function isUnsafeValue(value) {
  return !isSafeMarkupValue(value);
}

export function parseStyle(node) {
  const style = {};
  String(getAttribute(node, 'style') || '')
    .split(';')
    .forEach((declaration) => {
      const separator = declaration.indexOf(':');
      if (separator < 0) return;
      const key = declaration.slice(0, separator).trim();
      const value = declaration.slice(separator + 1).replace(/!important\s*$/i, '').trim();
      if (!key || !value || isUnsafeValue(value)) return;
      style[kebabToCamel(key)] = value;
    });
  return style;
}

export function coerceAttrValue(key, value) {
  const text = String(value);
  if (!NUMERIC_ATTRS.has(key)) return text;
  const normalized = /^(-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)(?:px)?$/i.exec(text.trim());
  if (!normalized) return text;
  return Number.parseFloat(normalized[1]);
}

export function collectAttrs(node) {
  const attrs = {};
  Array.from(node.attributes || []).forEach((attr) => {
    const name = attr.name;
    if (/^xmlns(:|$)/i.test(name) || /^(inkscape|sodipodi):/i.test(name)) return;
    if (['id', 'style', 'class', 'transform'].includes(name)) return;
    let key = kebabToCamel(name);
    if (name === 'href' || name === 'xlink:href' || key === 'xlinkHref') key = 'href';
    if (isUnsafeValue(attr.value)) return;
    attrs[key] = coerceAttrValue(key, attr.value);
  });

  Object.entries(parseStyle(node)).forEach(([key, value]) => {
    attrs[key] = coerceAttrValue(key, value);
  });
  return attrs;
}

export function isHidden(node) {
  const style = parseStyle(node);
  return getAttribute(node, 'display') === 'none' || style.display === 'none' || style.visibility === 'hidden';
}

export function isLocked(node) {
  return getAttribute(node, 'sodipodi:insensitive') === 'true' || getAttribute(node, 'data-locked') === 'true';
}

export function readableName(node, fallback) {
  return getAttribute(node, 'inkscape:label') || getAttribute(node, 'data-name') || getAttribute(node, 'id') || fallback;
}

export function parseLength(value) {
  const match = /^\s*(-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)\s*([a-z%]*)\s*$/i.exec(String(value ?? ''));
  if (!match) return null;
  return { value: Number.parseFloat(match[1]), unit: match[2].toLowerCase() };
}

export function toPixels(length) {
  const factor = PX_PER_UNIT[length.unit] ?? 1;
  return length.value * factor;
}

export function roundNumber(value) {
  return Number(value.toFixed(3));
}

export function getDocumentSize(root) {
  const viewBoxNumbers = String(getAttribute(root, 'viewBox') || '')
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number)
    .filter(Number.isFinite);
  const viewBox = viewBoxNumbers.length === 4
    ? { x: viewBoxNumbers[0], y: viewBoxNumbers[1], width: viewBoxNumbers[2], height: viewBoxNumbers[3] }
    : null;

  const widthLength = parseLength(getAttribute(root, 'width'));
  const heightLength = parseLength(getAttribute(root, 'height'));
  const physicalUnit = [widthLength?.unit, heightLength?.unit]
    .some((unit) => unit && unit !== 'px' && unit !== '%' && unit in PX_PER_UNIT);
  const unit = physicalUnit ? 'mm' : 'px';

  let width;
  let height;
  if (viewBox && viewBox.width > 0 && viewBox.height > 0) {
    // ViewBox coordinates are the editing coordinate system; physical size is kept in `unit`.
    width = viewBox.width;
    height = viewBox.height;
  } else {
    width = widthLength && widthLength.value > 0 && widthLength.unit !== '%'
      ? toPixels(widthLength)
      : (viewBox?.width || 800);
    height = heightLength && heightLength.value > 0 && heightLength.unit !== '%'
      ? toPixels(heightLength)
      : (viewBox?.height || 600);
  }

  return { width: roundNumber(width), height: roundNumber(height), unit, viewBox };
}

export function parseSvgDocument(source, warnings, seen) {
  let doc = null;
  try {
    doc = new DOMParser().parseFromString(source, 'image/svg+xml');
  } catch (error) {
    doc = null;
  }
  if (doc && !doc.querySelector?.('parsererror') && findSvg(doc)) return doc;

  addWarning(warnings, seen, 'SVG содержал ошибки разметки; импорт выполнен в режиме совместимости');
  try {
    const fallback = new DOMParser().parseFromString(source, 'text/html');
    if (findSvg(fallback)) return fallback;
  } catch (error) {
    // Fall through to the explicit error below.
  }
  throw new Error('Не удалось разобрать SVG-файл');
}

export function sanitizeTree(root, warnings, seen) {
  const cleanAttributes = (node) => {
    Array.from(node.attributes || []).forEach((attr) => {
      if (/^on/i.test(attr.name) || isUnsafeValue(attr.value)) {
        node.removeAttributeNode(attr);
      }
    });
  };

  const visit = (node) => {
    const tag = localName(node);
    if (STRIP_FROM_PREVIEW.has(tag)) {
      addWarning(warnings, seen, unsupportedMessage(tag));
      node.remove();
      return;
    }
    if (tag in UNSUPPORTED_MESSAGES) addWarning(warnings, seen, unsupportedMessage(tag));
    cleanAttributes(node);
    Array.from(node.children || []).forEach(visit);
  };

  cleanAttributes(root);
  Array.from(root.children || []).forEach(visit);
}

export function deduplicateIds(root) {
  const nodes = allElements(root);
  const used = new Set();
  const renamed = new Map();

  nodes.forEach((node) => {
    const id = getAttribute(node, 'id');
    if (!id) return;
    if (used.has(id)) {
      const replacement = createId('id', used);
      node.setAttribute('id', replacement);
      renamed.set(id, replacement);
      return;
    }
    used.add(id);
  });
  if (!renamed.size) return;

  nodes.forEach((node) => {
    Array.from(node.attributes || []).forEach((attr) => {
      const original = attr.value;
      let updated = original.replace(/url\(\s*(['"]?)#([^)'"\s]+)\1\s*\)/gi, (_, quote, ref) => `url(#${renamed.get(ref) || ref})`);
      if (updated.startsWith('#') && renamed.has(updated.slice(1))) {
        updated = `#${renamed.get(updated.slice(1))}`;
      }
      if (updated !== original) node.setAttribute(attr.name, updated);
    });
  });
}

export function serializeNode(node) {
  const markup = new XMLSerializer().serializeToString(node);
  if (/xlink:/i.test(markup) && !/xmlns:xlink=/.test(markup)) {
    return markup.replace(/^(\s*<[^\s>]+)/, `$1 xmlns:xlink="${XLINK_NS}"`);
  }
  return markup;
}

export function serializePreview(root, width, height) {
  const svg = root.cloneNode(true);
  svg.setAttribute('xmlns', SVG_NS);
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  if (!getAttribute(svg, 'viewBox')) svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  let markup = serializeNode(svg);
  if (/xlink:/i.test(markup) && !svg.hasAttribute('xmlns:xlink')) {
    svg.setAttribute('xmlns:xlink', XLINK_NS);
    markup = serializeNode(svg);
  }
  return markup;
}

export function coordAttr(attrs, key, fallback) {
  const value = attrs[key];
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number.parseFloat(value);
  if (!Number.isFinite(n)) return fallback;
  if (typeof value === 'string' && value.trim().endsWith('%')) return n / 100;
  return n;
}
