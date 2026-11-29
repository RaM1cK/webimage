import {
  SVG_NS,
  attrsToMarkup,
  buildFilterMarkup,
  buildGradientMarkup,
  buildPatternMarkup,
  colorToHex,
  createId,
  escapeXml,
  isSafeMarkupValue,
  kebabToCamel,
  parseTransformString,
  sanitizeMarkupString,
  transformToSvgString,
} from './svgMisc.js';

const XLINK_NS = 'http://www.w3.org/1999/xlink';
const INKSCAPE_NS = 'http://www.inkscape.org/namespaces/inkscape';
const SODIPODI_NS = 'http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd';

const SHAPE_TAGS = new Set([
  'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'star', 'path', 'image', 'text',
]);

const UNSUPPORTED_MESSAGES = {
  foreignobject: 'Элементы <foreignObject> не поддерживаются и пропущены',
  video: 'Видео не поддерживается и пропущено',
  audio: 'Аудио не поддерживается и пропущено',
  script: 'Скрипты удалены из соображений безопасности',
  iframe: 'Встроенные фреймы удалены',
  use: 'Элементы <use> не поддерживаются и пропущены',
  symbol: 'Символы <symbol> не поддерживаются и пропущены',
  marker: 'Маркеры <marker> не поддерживаются и пропущены',
  clippath: 'Обрезка <clipPath> не поддерживается и пропущена',
  mask: 'Маски <mask> не поддерживаются и пропущены',
  style: 'Встроенные стили <style> пропущены',
  object: 'Встроенные объекты удалены',
  embed: 'Встроенные объекты удалены',
};

// Elements that must never survive into preview markup (active content / external documents).
const STRIP_FROM_PREVIEW = new Set([
  'script', 'foreignobject', 'style', 'iframe', 'video', 'audio', 'object', 'embed',
]);

const NUMERIC_ATTRS = new Set([
  'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry',
  'width', 'height', 'dx', 'dy', 'strokeWidth', 'strokeOpacity', 'fillOpacity',
  'opacity', 'fontSize', 'letterSpacing', 'wordSpacing', 'strokeMiterlimit',
]);

const PX_PER_UNIT = {
  '': 1, px: 1, mm: 96 / 25.4, cm: 96 / 2.54, in: 96, pt: 96 / 72,
  pc: 16, q: 96 / 101.6, em: 16, rem: 16, ex: 8,
};

const FE_CANONICAL = {
  fegaussianblur: 'feGaussianBlur', feoffset: 'feOffset', feflood: 'feFlood',
  feblend: 'feBlend', fecomposite: 'feComposite', femerge: 'feMerge',
  femergenode: 'feMergeNode', fecolormatrix: 'feColorMatrix',
  fecomponenttransfer: 'feComponentTransfer', fefuncr: 'feFuncR',
  fefuncg: 'feFuncG', fefuncb: 'feFuncB', fefunca: 'feFuncA',
  fedropshadow: 'feDropShadow', fedisplacementmap: 'feDisplacementMap',
  femorphology: 'feMorphology', feturbulence: 'feTurbulence',
  fespecularlighting: 'feSpecularLighting', fediffuselighting: 'feDiffuseLighting',
  fepointlight: 'fePointLight', fedistantlight: 'feDistantLight',
  fespotlight: 'feSpotLight', feimage: 'feImage',
};

function localName(node) {
  return String(node?.localName || node?.nodeName || '').toLowerCase();
}

function getAttribute(node, name) {
  if (!node || typeof node.getAttribute !== 'function') return '';
  const direct = node.getAttribute(name);
  if (direct !== null && direct !== undefined) return String(direct);
  if (name.startsWith('xlink:')) return node.getAttributeNS(XLINK_NS, name.slice(6)) || '';
  if (name.startsWith('inkscape:')) return node.getAttributeNS(INKSCAPE_NS, name.slice(9)) || '';
  if (name.startsWith('sodipodi:')) return node.getAttributeNS(SODIPODI_NS, name.slice(9)) || '';
  return '';
}

function hasAttribute(node, name) {
  return !!node?.hasAttribute?.(name) || !!getAttribute(node, name);
}

function allElements(root) {
  if (!root) return [];
  return [root, ...Array.from(root.getElementsByTagName?.('*') || [])];
}

function findSvg(doc) {
  if (!doc) return null;
  if (doc.documentElement && localName(doc.documentElement) === 'svg') return doc.documentElement;
  return allElements(doc).find((node) => localName(node) === 'svg') || null;
}

function descendants(node, name) {
  return Array.from(node.getElementsByTagName('*')).filter((child) => localName(child) === name);
}

function addWarning(warnings, seen, message) {
  if (seen.has(message)) return;
  seen.add(message);
  warnings.push(message);
}

function unsupportedMessage(tag) {
  return UNSUPPORTED_MESSAGES[tag] || `Элемент <${tag}> не поддерживается и пропущен`;
}

function isUnsafeValue(value) {
  return !isSafeMarkupValue(value);
}

function parseStyle(node) {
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

function coerceAttrValue(key, value) {
  const text = String(value);
  if (!NUMERIC_ATTRS.has(key)) return text;
  const normalized = /^(-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)(?:px)?$/i.exec(text.trim());
  if (!normalized) return text;
  return Number.parseFloat(normalized[1]);
}

function collectAttrs(node) {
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

function isHidden(node) {
  const style = parseStyle(node);
  return getAttribute(node, 'display') === 'none' || style.display === 'none' || style.visibility === 'hidden';
}

function isLocked(node) {
  return getAttribute(node, 'sodipodi:insensitive') === 'true' || getAttribute(node, 'data-locked') === 'true';
}

function readableName(node, fallback) {
  return getAttribute(node, 'inkscape:label') || getAttribute(node, 'data-name') || getAttribute(node, 'id') || fallback;
}

function parseLength(value) {
  const match = /^\s*(-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)\s*([a-z%]*)\s*$/i.exec(String(value ?? ''));
  if (!match) return null;
  return { value: Number.parseFloat(match[1]), unit: match[2].toLowerCase() };
}

function toPixels(length) {
  const factor = PX_PER_UNIT[length.unit] ?? 1;
  return length.value * factor;
}

function roundNumber(value) {
  return Number(value.toFixed(3));
}

function getDocumentSize(root) {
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

function parseSvgDocument(source, warnings, seen) {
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

function sanitizeTree(root, warnings, seen) {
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

function deduplicateIds(root) {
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

function serializeNode(node) {
  const markup = new XMLSerializer().serializeToString(node);
  if (/xlink:/i.test(markup) && !/xmlns:xlink=/.test(markup)) {
    return markup.replace(/^(\s*<[^\s>]+)/, `$1 xmlns:xlink="${XLINK_NS}"`);
  }
  return markup;
}

function serializePreview(root, width, height) {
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

function coordAttr(attrs, key, fallback) {
  const value = attrs[key];
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number.parseFloat(value);
  if (!Number.isFinite(n)) return fallback;
  if (typeof value === 'string' && value.trim().endsWith('%')) return n / 100;
  return n;
}

function parseGradient(node, usedIds) {
  const attrs = collectAttrs(node);
  const stops = descendants(node, 'stop').map((stop, index, list) => {
    const style = parseStyle(stop);
    const color = style.stopColor || getAttribute(stop, 'stop-color') || '#000000';
    const rawOpacity = style.stopOpacity ?? getAttribute(stop, 'stop-opacity');
    const opacity = rawOpacity === '' || rawOpacity === undefined ? 1 : Number(rawOpacity);
    const normalized = Number.isFinite(opacity) ? opacity : 1;
    return {
      offset: getAttribute(stop, 'offset') || `${Math.round((index / Math.max(1, list.length - 1)) * 100)}%`,
      color,
      stopColor: color,
      opacity: normalized,
      stopOpacity: normalized,
      hex: colorToHex(color),
    };
  });

  return {
    id: getAttribute(node, 'id') || createId('gradient', usedIds),
    name: readableName(node, 'Узор'),
    type: localName(node) === 'radialgradient' ? 'radial' : 'linear',
    attrs,
    x1: coordAttr(attrs, 'x1', 0),
    y1: coordAttr(attrs, 'y1', 0),
    x2: coordAttr(attrs, 'x2', 1),
    y2: coordAttr(attrs, 'y2', 0),
    cx: coordAttr(attrs, 'cx', 0.5),
    cy: coordAttr(attrs, 'cy', 0.5),
    r: coordAttr(attrs, 'r', 0.5),
    fx: coordAttr(attrs, 'fx', coordAttr(attrs, 'cx', 0.5)),
    fy: coordAttr(attrs, 'fy', coordAttr(attrs, 'cy', 0.5)),
    gradientUnits: attrs.gradientUnits || 'objectBoundingBox',
    spreadMethod: attrs.spreadMethod || 'pad',
    gradientTransform: getAttribute(node, 'gradientTransform') || '',
    stops,
    transform: parseTransformString(getAttribute(node, 'gradientTransform')),
  };
}

function parseFilter(node, usedIds) {
  const primitives = [];
  const effects = [];
  Array.from(node.children || []).forEach((child) => {
    const tag = localName(child);
    if (!tag.startsWith('fe')) return;
    const attrs = collectAttrs(child);
    const type = FE_CANONICAL[tag] || child.tagName || tag;
    primitives.push({ type, attrs });

    if (tag === 'fegaussianblur') {
      effects.push({ type: 'blur', stdDeviation: Number(attrs.stdDeviation) || 2 });
    } else if (tag === 'fedropshadow' || tag === 'feoffset') {
      effects.push({
        type: 'shadow',
        dx: Number(attrs.dx) || 0,
        dy: Number(attrs.dy) || 0,
        stdDeviation: Number(attrs.stdDeviation) || 0,
        color: attrs.floodColor || '#000000',
        opacity: attrs.floodOpacity ?? 1,
      });
    } else if (tag === 'fecolormatrix') {
      effects.push({ type: 'colorMatrix', mode: attrs.type, values: attrs.values });
    }
  });

  return {
    id: getAttribute(node, 'id') || createId('filter', usedIds),
    name: readableName(node, 'Фильтр'),
    attrs: collectAttrs(node),
    primitives,
    effects,
  };
}

function collectDefs(root, usedIds) {
  const raw = [];
  const gradients = [];
  const filters = [];
  const nodes = allElements(root).slice(1);
  const containerNodes = nodes.filter((node) => localName(node) === 'defs');
  const structuredIds = new Set();

  nodes.forEach((node) => {
    const tag = localName(node);
    if (tag === 'lineargradient' || tag === 'radialgradient') {
      const gradient = parseGradient(node, usedIds);
      gradients.push(gradient);
      structuredIds.add(gradient.id);
    } else if (tag === 'filter') {
      const filter = parseFilter(node, usedIds);
      filters.push(filter);
      structuredIds.add(filter.id);
    }
  });

  containerNodes.forEach((container) => {
    const clone = container.cloneNode(true);
    Array.from(clone.querySelectorAll('linearGradient, radialGradient, filter')).forEach((child) => {
      const id = child.getAttribute('id');
      if (id && structuredIds.has(id)) child.remove();
    });
    if (clone.childNodes && clone.childNodes.length) raw.push(serializeNode(clone));
  });

  nodes.forEach((node) => {
    const tag = localName(node);
    if (['lineargradient', 'radialgradient', 'filter', 'defs'].includes(tag)) return;
    if (localName(node.parentNode) !== 'defs') return;
    raw.push(serializeNode(node));
  });

  return { raw: Array.from(new Set(raw.filter(Boolean))), gradients, filters };
}

function parseAnimations(node) {
  return Array.from(node.children || [])
    .filter((child) => ['animate', 'animatetransform', 'animatemotion'].includes(localName(child)))
    .map((child) => {
      const attrs = collectAttrs(child);
      const tag = child.tagName || localName(child);
      const anim = { type: tag, ...attrs };
      if (localName(child) === 'animatetransform') {
        anim.transformType = attrs.type || 'translate';
        anim.type = tag;
      }
      return anim;
    });
}

function parseText(node) {
  const textPathNode = descendants(node, 'textpath')[0];
  const tspans = descendants(node, 'tspan').map((tspan) => ({
    text: tspan.textContent || '',
    x: getAttribute(tspan, 'x'),
    y: getAttribute(tspan, 'y'),
    dx: getAttribute(tspan, 'dx'),
    dy: getAttribute(tspan, 'dy'),
  }));
  const text = (node.textContent || '').replace(/[\r\n]+/g, ' ').trim();
  const textPath = textPathNode ? {
    href: getAttribute(textPathNode, 'href') || getAttribute(textPathNode, 'xlink:href') || '',
    startOffset: getAttribute(textPathNode, 'startOffset') || '0',
    method: getAttribute(textPathNode, 'method') || 'align',
    spacing: getAttribute(textPathNode, 'spacing') || 'auto',
  } : null;
  return { text, textPath, tspans };
}

function parseElement(node, layerId, groupId, inheritedVisible, inheritedLocked, usedIds, warnings, seen) {
  const type = localName(node);
  const attrs = collectAttrs(node);
  let text = '';
  let textPath = null;
  let tspans;

  if (type === 'image') {
    const href = getAttribute(node, 'href') || getAttribute(node, 'xlink:href');
    if (href) attrs.href = href;
    addWarning(warnings, seen, 'Растровые вставки сохранены как <image>');
  }
  if (type === 'text') {
    const parsed = parseText(node);
    text = parsed.text;
    textPath = parsed.textPath;
    tspans = parsed.tspans;
    if (attrs.textAnchor && !attrs.textAlign) attrs.textAlign = attrs.textAnchor;
  }

  const id = getAttribute(node, 'id') || createId('el', usedIds);
  usedIds.add(id);
  const element = {
    id,
    type,
    layer: layerId,
    groupId: groupId || null,
    attrs,
    transform: parseTransformString(getAttribute(node, 'transform')),
    text,
    textPath,
    animations: parseAnimations(node),
    visible: inheritedVisible && !isHidden(node),
    locked: inheritedLocked || isLocked(node),
    name: readableName(node, type),
  };
  if (tspans?.length) element.tspans = tspans;
  return element;
}

function isLayerNode(node) {
  if (localName(node) !== 'g') return false;
  const groupMode = getAttribute(node, 'inkscape:groupmode') || getAttribute(node, 'groupmode');
  if (groupMode && groupMode.toLowerCase() === 'layer') return true;
  if (hasAttribute(node, 'data-layer')) return true;
  return /layer/i.test(getAttribute(node, 'id'));
}

function collectLayerNodes(root) {
  const result = [];
  const visit = (node) => {
    Array.from(node.children || []).forEach((child) => {
      if (isLayerNode(child)) result.push(child);
      visit(child);
    });
  };
  visit(root);
  return result;
}

function buildModel(root, warnings, seen) {
  const usedIds = new Set(allElements(root).map((node) => getAttribute(node, 'id')).filter(Boolean));
  const layerNodes = collectLayerNodes(root);
  const layers = layerNodes.length
    ? layerNodes.map((node, index) => {
      const id = getAttribute(node, 'id') || createId('layer', usedIds);
      usedIds.add(id);
      return {
        id,
        name: readableName(node, `Layer ${index + 1}`),
        visible: !isHidden(node),
        locked: isLocked(node),
      };
    })
    : [{ id: 'layer_1', name: 'Layer 1', visible: true, locked: false }];

  const layerByNode = new Map(layerNodes.map((node, index) => [node, layers[index].id]));
  const groups = [];
  const elements = [];

  const traverse = (node, layerId, groupId, inheritedVisible, inheritedLocked) => {
    Array.from(node.children || []).forEach((child) => {
      const tag = localName(child);
      if (tag === 'defs') return;
      if (tag in UNSUPPORTED_MESSAGES) {
        addWarning(warnings, seen, unsupportedMessage(tag));
        return;
      }

      if (isLayerNode(child)) {
        traverse(
          child,
          layerByNode.get(child) || layers[0].id,
          null,
          inheritedVisible && !isHidden(child),
          inheritedLocked || isLocked(child)
        );
        return;
      }
      if (tag === 'g') {
        const id = getAttribute(child, 'id') || createId('group', usedIds);
        usedIds.add(id);
        const group = {
          id,
          name: readableName(child, 'Группа'),
          layer: layerId,
          visible: inheritedVisible && !isHidden(child),
          locked: inheritedLocked || isLocked(child),
          transform: parseTransformString(getAttribute(child, 'transform')),
        };
        groups.push(group);
        traverse(child, layerId, id, group.visible, group.locked);
        return;
      }
      if (SHAPE_TAGS.has(tag)) {
        elements.push(parseElement(
          child, layerId, groupId, inheritedVisible, inheritedLocked, usedIds, warnings, seen
        ));
        return;
      }
      addWarning(warnings, seen, unsupportedMessage(tag));
      traverse(child, layerId, groupId, inheritedVisible, inheritedLocked);
    });
  };

  traverse(root, layers[0].id, null, true, false);

  // Draw.io и другие редакторы создают много вложенных структурных <g>.
  // Модель групп плоская, поэтому внешние обёртки часто остаются без элементов.
  const usedGroupIds = new Set(elements.map((element) => element.groupId).filter(Boolean));
  const nonEmptyGroups = groups.filter((group) => usedGroupIds.has(group.id));

  return { layers, groups: nonEmptyGroups, elements, defs: collectDefs(root, usedIds) };
}

function normalizeTransform(transform) {
  const result = {
    x: 0, y: 0, scaleX: 1, scaleY: 1, rotate: 0, skewX: 0, skewY: 0, originX: 0, originY: 0,
  };
  if (!transform || typeof transform !== 'object') return result;
  Object.keys(result).forEach((key) => {
    const value = transform[key];
    if (typeof value === 'number' && Number.isFinite(value)) result[key] = value;
    else if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) result[key] = Number(value);
  });
  return result;
}

function normalizeDefs(defs, usedIds) {
  const source = defs && typeof defs === 'object' ? defs : {};
  const list = (value) => (Array.isArray(value) ? value : []);
  const withId = (item, prefix) => {
    const value = item && typeof item === 'object' ? { ...item } : {};
    const id = typeof value.id === 'string' && value.id && !usedIds.has(value.id)
      ? value.id
      : createId(prefix, usedIds);
    value.id = id;
    usedIds.add(id);
    return value;
  };
  return {
    raw: list(source.raw).filter((item) => typeof item === 'string').map(sanitizeMarkupString),
    gradients: list(source.gradients).map((item) => withId(item, 'gradient')),
    filters: list(source.filters).map((item) => withId(item, 'filter')),
  };
}

/**
 * Import an SVG string into the editor project model.
 * @param {string} text SVG source
 * @param {{filename?: string}} [options]
 * @returns {{project: object, warnings: string[], previewMarkup: string}}
 */
export function parseSvgText(text, options = {}) {
  const source = String(text ?? '');
  const warnings = [];
  const seen = new Set();
  if (!source.trim()) throw new Error('SVG-файл пуст');

  const doc = parseSvgDocument(source, warnings, seen);
  const root = findSvg(doc);
  if (!root) throw new Error('SVG-файл не содержит корневой элемент <svg>');

  const { width, height, unit } = getDocumentSize(root);

  const cleanRoot = findSvg(doc.cloneNode(true));
  sanitizeTree(cleanRoot, warnings, seen);
  deduplicateIds(cleanRoot);

  const previewMarkup = serializePreview(cleanRoot, width, height);
  const model = buildModel(cleanRoot, warnings, seen);
  const project = {
    version: 2,
    width,
    height,
    unit,
    layers: model.layers,
    groups: model.groups,
    elements: model.elements,
    defs: model.defs,
  };
  if (options.filename) {
    project.name = String(options.filename).replace(/\.svg$/i, '');
  }
  return { project, warnings, previewMarkup };
}

/**
 * Validate and normalize an existing .vdraw project.
 * @param {string} text JSON project source
 * @returns {object} project
 */
export function parseVdrawText(text) {
  let data;
  try {
    data = JSON.parse(String(text ?? ''));
  } catch (error) {
    throw new Error('Некорректный JSON файла .vdraw');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)
    || !Array.isArray(data.layers) || !Array.isArray(data.elements)) {
    throw new Error('Некорректный формат файла .vdraw');
  }

  const usedIds = new Set();
  const uniqueId = (value, prefix) => {
    const id = typeof value === 'string' && value && !usedIds.has(value) ? value : createId(prefix, usedIds);
    usedIds.add(id);
    return id;
  };

  const layers = data.layers
    .filter((layer) => layer && typeof layer === 'object')
    .map((layer) => ({
      id: uniqueId(layer.id, 'layer'),
      name: typeof layer.name === 'string' && layer.name ? layer.name : 'Layer',
      visible: layer.visible !== false,
      locked: !!layer.locked,
    }));
  if (!layers.length) layers.push({ id: uniqueId('layer_1', 'layer'), name: 'Layer 1', visible: true, locked: false });
  const layerIds = new Set(layers.map((layer) => layer.id));
  const firstLayer = layers[0].id;

  const groups = (Array.isArray(data.groups) ? data.groups : [])
    .filter((group) => group && typeof group === 'object')
    .map((group) => ({
      id: uniqueId(group.id, 'group'),
      name: typeof group.name === 'string' && group.name ? group.name : 'Группа',
      layer: layerIds.has(group.layer) ? group.layer : firstLayer,
      visible: group.visible !== false,
      locked: !!group.locked,
      transform: normalizeTransform(group.transform),
    }));
  const groupIds = new Set(groups.map((group) => group.id));

  const elements = data.elements
    .filter((element) => element && SHAPE_TAGS.has(element.type))
    .map((element) => ({
      id: uniqueId(element.id, 'el'),
      type: element.type,
      layer: layerIds.has(element.layer) ? element.layer : firstLayer,
      groupId: groupIds.has(element.groupId) ? element.groupId : null,
      attrs: element.attrs && typeof element.attrs === 'object' && !Array.isArray(element.attrs)
        ? { ...element.attrs }
        : {},
      transform: normalizeTransform(element.transform),
      text: typeof element.text === 'string' ? element.text : '',
      textPath: element.textPath && typeof element.textPath === 'object' ? { ...element.textPath } : null,
      animations: Array.isArray(element.animations) ? element.animations.map((animation) => ({ ...animation })) : [],
      effects: Array.isArray(element.effects) ? element.effects.map((effect) => ({ ...effect, params: effect?.params && typeof effect.params === 'object' ? { ...effect.params } : {} })) : [],
      tspans: Array.isArray(element.tspans) ? element.tspans.map((tspan) => ({ ...tspan })) : undefined,
      visible: element.visible !== false,
      locked: !!element.locked,
      helper: !!element.helper,
      name: typeof element.name === 'string' && element.name ? element.name : element.type,
    }));

  return {
    version: Number.isFinite(Number(data.version)) ? Number(data.version) : 2,
    width: Number.isFinite(Number(data.width)) && Number(data.width) > 0 ? Number(data.width) : 800,
    height: Number.isFinite(Number(data.height)) && Number(data.height) > 0 ? Number(data.height) : 600,
    unit: data.unit === 'mm' ? 'mm' : 'px',
    layers,
    groups,
    elements,
    defs: normalizeDefs(data.defs, usedIds),
    activeLayerId: layerIds.has(data.activeLayerId) ? data.activeLayerId : firstLayer,
    selectedIds: Array.isArray(data.selectedIds) ? data.selectedIds.filter((id) => typeof id === 'string') : [],
  };
}

function readFileAsText(file) {
  return new Promise((resolve, reject) => {
    if (!file || typeof FileReader === 'undefined') {
      reject(new Error('FileReader недоступен'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error || new Error('Не удалось прочитать файл'));
    reader.onabort = () => reject(new Error('Чтение файла отменено'));
    reader.readAsText(file);
  });
}

export function loadSvgFile(file) {
  return readFileAsText(file).then((text) => parseSvgText(text, { filename: file?.name || '' }));
}

export function loadVdrawFile(file) {
  return readFileAsText(file).then((text) => parseVdrawText(text));
}

// Re-exported so callers can build fallback defs markup without importing svgMisc directly.
export { attrsToMarkup, buildFilterMarkup, buildGradientMarkup, buildPatternMarkup, escapeXml, transformToSvgString };
