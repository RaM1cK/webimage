import { getSvgPoint, shapeToPathD } from '../svgUtils';


export const HANDLES = [
  ['nw', 0, 0], ['n', 0.5, 0], ['ne', 1, 0],
  ['e', 1, 0.5], ['se', 1, 1], ['s', 0.5, 1],
  ['sw', 0, 1], ['w', 0, 0.5],
];

export function syncTextPathHelpers(canvasObj) {
    const toRemove = [];
    canvasObj.elements.forEach((el) => {
      if (!el.helper || !el.helperFor) return;
      const owner = canvasObj.getElement(el.helperFor);
      if (!owner) {
        toRemove.push(el.id);
        return;
      }
      if (!el.helperTarget) return; // circular/self helper — не синхронизируем по форме цели
      const target = canvasObj.getElement(el.helperTarget);
      if (!target) {
        toRemove.push(el.id);
        return;
      }
      const d = shapeToPathD(target);
      if (!d) return;
      const sameD = (el.attrs?.d || '') === d;
      const sameLayer = el.layer === (target.layer || el.layer);
      const t = el.transform || {};
      const tt = target.transform || {};
      const sameTransform = ['x', 'y', 'scaleX', 'scaleY', 'rotate', 'skewX', 'skewY', 'originX', 'originY']
        .every((k) => Number(t[k] || 0) === Number(tt[k] || 0));
      if (sameD && sameLayer && sameTransform) return;
      canvasObj.updateElement(el.id, {
        attrs: { ...el.attrs, d, fill: 'none', stroke: 'none' },
        transform: { ...tt },
        layer: target.layer || el.layer,
        helperTarget: el.helperTarget,
      });
    });
    if (toRemove.length) canvasObj.removeElements(toRemove);
  }

export const getElementCenterForAlign = (element) => {
    const t = element.transform || {};
    return { x: (t.originX || 0) + (t.x || 0), y: (t.originY || 0) + (t.y || 0) };
  };

export const setElementCenter = (canvasObj, element, x, y) => {
    canvasObj.updateElement(element.id, {
      transform: { x: x - (element.transform?.originX || 0), y: y - (element.transform?.originY || 0) },
    });
  };

export function readSelectionBounds(svg, selectedIds) {
  if (!svg || !selectedIds.length) return null;
  const nodes = Array.from(svg.querySelectorAll('[data-id]'))
    .filter((node) => selectedIds.includes(node.getAttribute('data-id')));
  if (!nodes.length) return null;

  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  nodes.forEach((node) => {
    const rect = node.getBoundingClientRect();
    if (!rect.width && !rect.height) return;
    const topLeft = getSvgPoint(svg, rect.left, rect.top);
    const bottomRight = getSvgPoint(svg, rect.right, rect.bottom);
    minX = Math.min(minX, topLeft.x, bottomRight.x);
    minY = Math.min(minY, topLeft.y, bottomRight.y);
    maxX = Math.max(maxX, topLeft.x, bottomRight.x);
    maxY = Math.max(maxY, topLeft.y, bottomRight.y);
  });
  if (!Number.isFinite(minX)) return null;
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function buildSelectionBounds(selectionBounds) {
  if (!selectionBounds) return null;
  return {
    ...selectionBounds,
    handles: HANDLES.map(([name, fx, fy]) => ({ name, x: selectionBounds.x + selectionBounds.width * fx, y: selectionBounds.y + selectionBounds.height * fy })),
    rotateX: selectionBounds.x + selectionBounds.width / 2,
    rotateY: selectionBounds.y - 24,
  };
}
