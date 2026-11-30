import { createId, parseTransformString } from '../svgMisc';
import { SHAPE_TAGS, UNSUPPORTED_MESSAGES } from './svgImportConstants';
import { addWarning, allElements, collectAttrs, descendants, getAttribute, hasAttribute, isHidden, isLocked, localName, readableName, unsupportedMessage } from './svgImportDom';
import { collectDefs } from './svgImportDefs';


export function parseAnimations(node) {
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

export function parseText(node) {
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

export function parseElement(node, layerId, groupId, inheritedVisible, inheritedLocked, usedIds, warnings, seen) {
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

export function isLayerNode(node) {
  if (localName(node) !== 'g') return false;
  const groupMode = getAttribute(node, 'inkscape:groupmode') || getAttribute(node, 'groupmode');
  if (groupMode && groupMode.toLowerCase() === 'layer') return true;
  if (hasAttribute(node, 'data-layer')) return true;
  return /layer/i.test(getAttribute(node, 'id'));
}

export function collectLayerNodes(root) {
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

export function buildModel(root, warnings, seen) {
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

export function normalizeTransform(transform) {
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
