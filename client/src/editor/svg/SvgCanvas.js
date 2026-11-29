import BaseCanvas from '../core/BaseCanvas';
import {
  attrsToMarkup,
  buildDefsMarkup,
  camelToKebab,
  createId,
  escapeXml,
  getElementCenter,
  normalizeTransform,
  starPoints,
  transformToSvgString,
} from './svgUtils';

function createDefaultLayer(name = 'Слой 1') {
  return { id: createId('layer'), name, visible: true, locked: false };
}

function emptyDefs() {
  return { raw: [], gradients: [], filters: [] };
}

export default class SvgCanvas extends BaseCanvas {
  constructor() {
    super('svg');
    this.newDocument(800, 600, 'px');
  }

  newDocument(width = 800, height = 600, unit = 'px') {
    this.width = Number(width) || 800;
    this.height = Number(height) || 600;
    this.unit = unit === 'mm' ? 'mm' : 'px';
    this.elements = [];
    this.layers = [createDefaultLayer()];
    this.groups = [];
    this.defs = emptyDefs();
    this.activeLayerId = this.layers[0].id;
    this.selectedId = null;
    this.selectedIds = [];
  }

  addElement(element) {
    const transform = normalizeTransform({
      ...(element.transform || {}),
      originX: element.transform?.originX ?? getElementCenter({ ...element, transform: element.transform || {} }).x,
      originY: element.transform?.originY ?? getElementCenter({ ...element, transform: element.transform || {} }).y,
    });
    const created = {
      id: element.id || createId('el'),
      type: element.type,
      attrs: { fill: 'none', stroke: '#d4d4d4', strokeWidth: 2, ...(element.attrs || {}) },
      transform,
      layer: element.layer || this.activeLayerId || this.layers[0]?.id,
      groupId: element.groupId || null,
      visible: element.visible !== false,
      locked: !!element.locked,
      name: element.name || element.type,
      text: element.text || '',
      textPath: element.textPath || null,
      animations: Array.isArray(element.animations) ? element.animations : [],
      effects: Array.isArray(element.effects) ? element.effects : [],
      tspans: Array.isArray(element.tspans) ? element.tspans : undefined,
      helper: !!element.helper,
      helperFor: element.helperFor || null,
      helperTarget: element.helperTarget || null,
    };

    this.elements.push(created);
    return created;
  }

  updateElement(id, patch = {}) {
    const element = this.elements.find((item) => item.id === id);
    if (!element) return null;

    if (patch.attrs) element.attrs = { ...element.attrs, ...patch.attrs };
    if (patch.transform) element.transform = normalizeTransform({ ...element.transform, ...patch.transform });
    if (patch.text != null) element.text = patch.text;
    if (patch.textPath !== undefined) element.textPath = patch.textPath;
    if (patch.animations !== undefined) element.animations = patch.animations;
    if (patch.effects !== undefined) element.effects = patch.effects;

    Object.entries(patch).forEach(([key, value]) => {
      if (!['attrs', 'transform', 'text', 'textPath', 'animations', 'effects'].includes(key)) {
        element[key] = value;
      }
    });

    return element;
  }

  removeElement(id) {
    this.elements = this.elements.filter((element) => element.id !== id);
    this.selectedIds = this.selectedIds.filter((item) => item !== id);
    if (this.selectedId === id) this.selectedId = this.selectedIds[0] || null;
  }

  removeElements(ids) {
    const set = new Set(ids);
    this.elements = this.elements.filter((element) => !set.has(element.id));
    this.selectedIds = this.selectedIds.filter((id) => !set.has(id));
    if (set.has(this.selectedId)) this.selectedId = this.selectedIds[0] || null;
  }

  setSelection(ids) {
    const existing = new Set(this.elements.map((element) => element.id));
    this.selectedIds = (Array.isArray(ids) ? ids : [ids]).filter((id) => id && existing.has(id));
    this.selectedId = this.selectedIds[this.selectedIds.length - 1] || null;
  }

  getElement(id) {
    return this.elements.find((element) => element.id === id) || null;
  }

  getSelected() {
    return this.elements.find((element) => element.id === this.selectedId) || null;
  }

  getSelectedElements() {
    return this.elements.filter((element) => this.selectedIds.includes(element.id));
  }

  addLayer(name) {
    const layer = createDefaultLayer(name || `Слой ${this.layers.length + 1}`);
    this.layers.push(layer);
    this.activeLayerId = layer.id;
    return layer;
  }

  removeLayer(id) {
    if (this.layers.length <= 1) return;
    this.layers = this.layers.filter((layer) => layer.id !== id);
    this.groups = this.groups.filter((group) => group.layer !== id);
    this.elements.forEach((element) => {
      if (element.layer === id) element.layer = this.layers[0].id;
    });
    if (this.activeLayerId === id) this.activeLayerId = this.layers[0].id;
  }

  moveLayer(id, direction) {
    const index = this.layers.findIndex((layer) => layer.id === id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= this.layers.length) return;
    const [layer] = this.layers.splice(index, 1);
    this.layers.splice(target, 0, layer);
  }

  addGroup(name, ids) {
    const group = {
      id: createId('group'),
      name: name || `Группа ${this.groups.length + 1}`,
      layer: this.activeLayerId || this.layers[0]?.id,
      visible: true,
      locked: false,
      transform: normalizeTransform(),
    };
    this.groups.push(group);
    const set = new Set(ids);
    this.elements.forEach((element) => {
      if (set.has(element.id)) element.groupId = group.id;
    });
    return group;
  }

  ungroup(id) {
    this.elements.forEach((element) => {
      if (element.groupId === id) element.groupId = null;
    });
    this.groups = this.groups.filter((group) => group.id !== id);
  }

  addDef(type, def) {
    const key = type === 'gradient' ? 'gradients' : 'filters';
    if (!this.defs[key]) this.defs[key] = [];
    const created = { ...def, id: def.id || createId(type) };
    this.defs[key].push(created);
    return created;
  }

  updateDef(type, id, patch) {
    const key = type === 'gradient' ? 'gradients' : 'filters';
    const def = (this.defs[key] || []).find((item) => item.id === id);
    if (!def) return null;
    Object.assign(def, patch);
    return def;
  }

  removeDef(type, id) {
    const key = type === 'gradient' ? 'gradients' : 'filters';
    this.defs[key] = (this.defs[key] || []).filter((item) => item.id !== id);
  }

  toJSON() {
    return {
      version: 2,
      width: this.width,
      height: this.height,
      unit: this.unit,
      layers: this.layers,
      groups: this.groups,
      elements: this.elements,
      defs: this.defs,
      activeLayerId: this.activeLayerId,
      selectedIds: this.selectedIds,
    };
  }

  fromJSON(data) {
    if (!data) return;
    this.width = Number(data.width) || 800;
    this.height = Number(data.height) || 600;
    this.unit = data.unit === 'mm' ? 'mm' : 'px';
    this.layers = Array.isArray(data.layers) && data.layers.length ? data.layers.map((layer) => ({
      id: layer.id || createId('layer'),
      name: layer.name || 'Слой',
      visible: layer.visible !== false,
      locked: !!layer.locked,
    })) : [createDefaultLayer()];
    this.groups = Array.isArray(data.groups) ? data.groups.map((group) => ({
      id: group.id || createId('group'),
      name: group.name || 'Группа',
      layer: group.layer || this.layers[0].id,
      visible: group.visible !== false,
      locked: !!group.locked,
      transform: normalizeTransform(group.transform),
    })) : [];
    this.elements = (Array.isArray(data.elements) ? data.elements : []).map((element) => ({
      id: element.id || createId('el'),
      type: element.type || 'path',
      attrs: element.attrs || {},
      transform: normalizeTransform(element.transform),
      layer: element.layer || this.layers[0].id,
      groupId: element.groupId || null,
      visible: element.visible !== false,
      locked: !!element.locked,
      name: element.name || element.type || 'Объект',
      text: element.text || '',
      textPath: element.textPath || null,
      animations: Array.isArray(element.animations) ? element.animations : [],
      effects: Array.isArray(element.effects) ? element.effects : [],
      tspans: Array.isArray(element.tspans) ? element.tspans : undefined,
      helper: !!element.helper,
      helperFor: element.helperFor || null,
      helperTarget: element.helperTarget || null,
    }));
    const sourceDefs = data.defs || {};
    this.defs = {
      raw: Array.isArray(sourceDefs.raw) ? sourceDefs.raw : [],
      gradients: Array.isArray(sourceDefs.gradients) ? sourceDefs.gradients : [],
      filters: Array.isArray(sourceDefs.filters) ? sourceDefs.filters : [],
    };
    this.activeLayerId = data.activeLayerId && this.layers.some((layer) => layer.id === data.activeLayerId)
      ? data.activeLayerId
      : this.layers[0].id;
    this.selectedIds = Array.isArray(data.selectedIds) ? data.selectedIds : [];
    this.selectedId = this.selectedIds[this.selectedIds.length - 1] || null;
  }

  renderElementToSvg(element) {
    if (element.visible === false) return '';

    const attrs = { ...element.attrs };
    attrs.id = element.id;
    if (element.helper) attrs.visibility = 'hidden';
    const transform = transformToSvgString(element.transform);
    if (transform) attrs.transform = transform;
    if (element.effects?.length) attrs.filter = `url(#fx_${element.id})`;

    const animationMarkup = (element.animations || []).map((animation) => {
      const safe = { ...animation };
      delete safe.id;
      const rawType = String(safe.type || 'animate');
      const transformType = safe.transformType;
      delete safe.type;
      delete safe.transformType;
      const tag = /^animate(Motion|Transform)?$/i.test(rawType) ? rawType : 'animate';
      if (tag.toLowerCase() === 'animatetransform') {
        safe.type = transformType || safe.type || 'translate';
        safe.attributeName = safe.attributeName || 'transform';
      }
      return `<${tag} ${attrsToMarkup(safe)} />`;
    }).join('\n');

    switch (element.type) {
      case 'rect':
        return `<rect ${attrsToMarkup({ ...attrs, x: attrs.x ?? 0, y: attrs.y ?? 0, width: attrs.width ?? 0, height: attrs.height ?? 0, rx: attrs.rx ?? 0, ry: attrs.ry ?? attrs.rx ?? 0 })}>${animationMarkup}</rect>`;
      case 'ellipse':
        return `<ellipse ${attrsToMarkup({ ...attrs, cx: attrs.cx ?? 0, cy: attrs.cy ?? 0, rx: attrs.rx ?? 0, ry: attrs.ry ?? 0 })}>${animationMarkup}</ellipse>`;
      case 'circle':
        return `<circle ${attrsToMarkup({ ...attrs, cx: attrs.cx ?? 0, cy: attrs.cy ?? 0, r: attrs.r ?? 0 })}>${animationMarkup}</circle>`;
      case 'line':
        return `<line ${attrsToMarkup({ ...attrs, x1: attrs.x1 ?? 0, y1: attrs.y1 ?? 0, x2: attrs.x2 ?? 0, y2: attrs.y2 ?? 0 })}>${animationMarkup}</line>`;
      case 'polyline':
        return `<polyline ${attrsToMarkup({ ...attrs, points: attrs.points || '' })}>${animationMarkup}</polyline>`;
      case 'polygon':
      case 'star':
        return `<polygon ${attrsToMarkup({ ...attrs, points: attrs.points || '' })}>${animationMarkup}</polygon>`;
      case 'path':
        return `<path ${attrsToMarkup({ ...attrs, d: attrs.d || '' })}>${animationMarkup}</path>`;
      case 'image':
        return `<image ${attrsToMarkup({ ...attrs, href: attrs.href || '', x: attrs.x ?? 0, y: attrs.y ?? 0, width: attrs.width ?? 0, height: attrs.height ?? 0 })}>${animationMarkup}</image>`;
      case 'text': {
        const textAttrs = { ...attrs };
        delete textAttrs.textPathHref;
        delete textAttrs.textPathStartOffset;
        if (textAttrs.textAlign && !textAttrs.textAnchor) textAttrs.textAnchor = textAttrs.textAlign;
        delete textAttrs.textAlign;
        const text = escapeXml(element.text || '');
        let inner = text;
        if (element.textPath?.href) {
          const pathAttrs = {
            href: element.textPath.href,
            'xlink:href': element.textPath.href,
            startOffset: element.textPath.startOffset || '0%',
            method: element.textPath.method,
            spacing: element.textPath.spacing,
          };
          inner = `<textPath ${attrsToMarkup(pathAttrs)}>${text}</textPath>`;
        }
        return `<text ${attrsToMarkup({ ...textAttrs, x: attrs.x ?? 0, y: attrs.y ?? 0 })}>${inner}${animationMarkup}</text>`;
      }
      default:
        return '';
    }
  }

  toSVGString() {
    const defsMarkup = buildDefsMarkup(this);
    const layerOrder = this.layers.map((layer) => layer.id);
    const parts = [];

    this.layers.forEach((layer) => {
      const layerAttrs = { id: layer.id };
      if (layer.visible === false) layerAttrs.display = 'none';
      if (layer.locked) layerAttrs.pointerEvents = 'none';
      const layerElements = this.elements.filter((element) => element.layer === layer.id);
      const loose = layerElements.filter((element) => !element.groupId);
      const groups = this.groups.filter((group) => group.layer === layer.id);

      const looseMarkup = loose.map((element) => this.renderElementToSvg(element)).filter(Boolean).join('\n');
      const groupsMarkup = groups.map((group) => {
        const groupAttrs = { id: group.id };
        if (group.visible === false) groupAttrs.display = 'none';
        const transform = transformToSvgString(group.transform);
        if (transform) groupAttrs.transform = transform;
        if (group.locked) groupAttrs.pointerEvents = 'none';
        const children = layerElements
          .filter((element) => element.groupId === group.id)
          .map((element) => this.renderElementToSvg(element))
          .filter(Boolean)
          .join('\n');
        return `<g ${attrsToMarkup(groupAttrs)}>\n${children}\n</g>`;
      }).join('\n');

      parts.push(`<g ${attrsToMarkup(layerAttrs)}>\n${looseMarkup}\n${groupsMarkup}\n</g>`);
    });

    const orphanElements = this.elements.filter((element) => !layerOrder.includes(element.layer));
    if (orphanElements.length) {
      parts.push(`<g>\n${orphanElements.map((element) => this.renderElementToSvg(element)).filter(Boolean).join('\n')}\n</g>`);
    }

    const body = parts.filter(Boolean).join('\n');
    const size = `${roundSize(this.width)}${this.unit}`;
    const height = `${roundSize(this.height)}${this.unit}`;

    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${size}" height="${height}" viewBox="0 0 ${roundSize(this.width)} ${roundSize(this.height)}">
<defs>
${defsMarkup}
</defs>
${body}
</svg>`;
  }
}

function roundSize(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : 0;
}

export { createId, starPoints, camelToKebab };
