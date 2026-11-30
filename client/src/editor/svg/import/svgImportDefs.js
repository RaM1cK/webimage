import { colorToHex, createId, parseTransformString, sanitizeMarkupString } from '../svgMisc';
import { FE_CANONICAL } from './svgImportConstants';
import { allElements, collectAttrs, coordAttr, descendants, getAttribute, localName, parseStyle, readableName, serializeNode } from './svgImportDom';


export function parseGradient(node, usedIds) {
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

export function parseFilter(node, usedIds) {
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

export function collectDefs(root, usedIds) {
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

export function normalizeDefs(defs, usedIds) {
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
