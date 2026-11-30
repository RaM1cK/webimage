import { normalizeTransform, round, starPoints } from './svgGeometry';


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
