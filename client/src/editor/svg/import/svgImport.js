import { createId } from '../svgMisc';
import { SHAPE_TAGS } from './svgImportConstants';
import { buildModel, normalizeTransform } from './svgImportElements';
import { normalizeDefs } from './svgImportDefs';
import { deduplicateIds, findSvg, getDocumentSize, parseSvgDocument, sanitizeTree, serializePreview } from './svgImportDom';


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
