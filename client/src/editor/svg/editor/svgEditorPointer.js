import { SHAPE_TOOLS, createShapeElement, getSvgPoint, updateShapeDuringDraw } from '../svgUtils';

export function createPointerHandlers(ctx) {
  const { canvasObj, svgRef, activeTool, drawing, view, selectedIds, panKeyRef, setDrawing, setView, setStatus, sync, pushHistory, getSelectionBounds, selectElement } = ctx;

const onMouseDown = (e) => {
    if (e.button === 1) {
      const ctm = svgRef.current?.getScreenCTM();
      setDrawing({ type: 'pan', startClientX: e.clientX, startClientY: e.clientY, startView: { ...view }, scale: ctm?.a || 1 });
      e.preventDefault();
      return;
    }
    if (e.button === 0 && (panKeyRef.current || e.ctrlKey || e.metaKey)) {
      const ctm = svgRef.current?.getScreenCTM();
      const id = e.target.closest?.('[data-id]')?.getAttribute('data-id') || null;
      setDrawing({ type: 'panPending', startClientX: e.clientX, startClientY: e.clientY, startView: { ...view }, scale: ctm?.a || 1, targetId: id });
      e.preventDefault();
      return;
    }
    const handle = e.target.getAttribute?.('data-handle');
    if (handle) {
      const bounds = getSelectionBounds();
      if (!bounds) return;
      const point = getSvgPoint(svgRef.current, e.clientX, e.clientY);
      setDrawing({
        type: 'transform',
        mode: handle === 'rotate' ? 'rotate' : 'scale',
        handle,
        startX: point.x,
        startY: point.y,
        bounds,
        centerX: bounds.x + bounds.width / 2,
        centerY: bounds.y + bounds.height / 2,
        originals: canvasObj.getSelectedElements().map((el) => ({ id: el.id, transform: { ...el.transform } })),
        moved: false,
      });
      e.stopPropagation();
      return;
    }
    if (e.target.closest('.no-draw')) return;
    const point = getSvgPoint(svgRef.current, e.clientX, e.clientY);

    if (activeTool === 'select') {
      let id = e.target.closest?.('[data-id]')?.getAttribute('data-id') || null;

      if (e.altKey) {
        const idsAtPoint = [...new Set(
          (document.elementsFromPoint(e.clientX, e.clientY) || [])
            .map((node) => node.closest?.('[data-id]')?.getAttribute('data-id'))
            .filter(Boolean)
        )].filter((hitId) => {
          const el = canvasObj.elements.find((item) => item.id === hitId);
          return el && !el.locked && !el.helper && el.visible !== false;
        });
        if (idsAtPoint.length) {
          const current = selectedIds[0];
          const idx = idsAtPoint.indexOf(current);
          id = idsAtPoint[(idx + 1) % idsAtPoint.length];
        }
      }

      const element = canvasObj.elements.find((el) => el.id === id);
      if (element && !element.locked) {
        const additive = (e.shiftKey || e.ctrlKey || e.metaKey) && !e.altKey;
        selectElement(id, additive);
        if (canvasObj.selectedIds.includes(id)) {
          setDrawing({
            type: 'move',
            startX: point.x,
            startY: point.y,
            originals: canvasObj.getSelectedElements().map((el) => ({ id: el.id, transform: { ...el.transform } })),
            moved: false,
          });
        }
      } else {
        selectElement(null, false);
      }
      return;
    }

    if (SHAPE_TOOLS.has(activeTool)) {
      if ((activeTool === 'polyline' || activeTool === 'polygon') && drawing?.type === 'poly' && drawing.tool === activeTool) {
        const pts = [...drawing.points, { x: point.x, y: point.y }];
        canvasObj.updateElement(drawing.id, { attrs: { points: pts.map((p) => `${p.x},${p.y}`).join(' ') } });
        setDrawing({ ...drawing, points: pts });
        sync();
        return;
      }

      if (activeTool === 'polyline' || activeTool === 'polygon') {
        const element = createShapeElement(canvasObj, activeTool, point.x, point.y);
        if (element) {
          canvasObj.setSelection([element.id]);
          setDrawing({ type: 'poly', tool: activeTool, id: element.id, points: [{ x: point.x, y: point.y }] });
          setStatus(activeTool === 'polyline' ? 'Ломаная: кликайте точки, Enter/двойной клик/ПКМ — завершить, Esc — отмена' : 'Многоугольник: кликайте точки, Enter/двойной клик/ПКМ — завершить, Esc — отмена');
          sync();
        }
        return;
      }

      const element = createShapeElement(canvasObj, activeTool, point.x, point.y);
      if (element) {
        canvasObj.setSelection([element.id]);
        setDrawing({ type: 'draw', tool: activeTool, startX: point.x, startY: point.y, id: element.id });
        sync();
      }
    }
  };

const onMouseMove = (e) => {
    if (!drawing) return;
    if (drawing.type === 'panPending') {
      const dist = Math.hypot(e.clientX - drawing.startClientX, e.clientY - drawing.startClientY);
      if (dist > 4) setDrawing((d) => (d?.type === 'panPending' ? { ...d, type: 'pan' } : d));
      return;
    }
    if (drawing.type === 'pan') {
      const dx = (e.clientX - drawing.startClientX) / (drawing.scale || 1);
      const dy = (e.clientY - drawing.startClientY) / (drawing.scale || 1);
      setView({ x: drawing.startView.x - dx, y: drawing.startView.y - dy, zoom: drawing.startView.zoom });
      return;
    }
    const point = getSvgPoint(svgRef.current, e.clientX, e.clientY);

    if (drawing.type === 'move') {
      const dx = point.x - drawing.startX;
      const dy = point.y - drawing.startY;
      if (!drawing.moved && (dx || dy)) setDrawing((d) => (d ? { ...d, moved: true } : d));
      drawing.originals.forEach(({ id, transform }) => {
        canvasObj.updateElement(id, { transform: { x: (transform.x || 0) + dx, y: (transform.y || 0) + dy } });
      });
      sync();
      return;
    }

    if (drawing.type === 'poly') {
      const pts = [...drawing.points, { x: point.x, y: point.y }];
      canvasObj.updateElement(drawing.id, { attrs: { points: pts.map((p) => `${p.x},${p.y}`).join(' ') } });
      sync();
      return;
    }

    if (drawing.type === 'draw') {
      updateShapeDuringDraw(canvasObj, drawing.id, drawing.tool, { x: drawing.startX, y: drawing.startY }, point);
      sync();
      return;
    }

    if (drawing.type === 'transform') {
      const b = drawing.bounds;
      let fx = 1; let fy = 1; let shiftX = 0; let shiftY = 0;
      if (drawing.mode === 'rotate') {
        const startAngle = Math.atan2(drawing.startY - drawing.centerY, drawing.startX - drawing.centerX);
        const angle = Math.atan2(point.y - drawing.centerY, point.x - drawing.centerX);
        const delta = ((angle - startAngle) * 180) / Math.PI;
        drawing.originals.forEach(({ id, transform }) => {
          const originX = transform.originX || 0;
          const originY = transform.originY || 0;
          const oldCenterX = originX + (transform.x || 0);
          const oldCenterY = originY + (transform.y || 0);
          const vx = oldCenterX - drawing.centerX;
          const vy = oldCenterY - drawing.centerY;
          const radians = (delta * Math.PI) / 180;
          const nextX = drawing.centerX + vx * Math.cos(radians) - vy * Math.sin(radians);
          const nextY = drawing.centerY + vx * Math.sin(radians) + vy * Math.cos(radians);
          canvasObj.updateElement(id, {
            transform: {
              rotate: (transform.rotate || 0) + delta,
              x: nextX - originX,
              y: nextY - originY,
            },
          });
        });
      } else {
        const { handle } = drawing;
        let left = b.x; let top = b.y; let right = b.x + b.width; let bottom = b.y + b.height;
        if (handle.includes('w')) left = Math.min(point.x, right - 1);
        if (handle.includes('e')) right = Math.max(point.x, left + 1);
        if (handle.includes('n')) top = Math.min(point.y, bottom - 1);
        if (handle.includes('s')) bottom = Math.max(point.y, top + 1);
        fx = (right - left) / (b.width || 1);
        fy = (bottom - top) / (b.height || 1);
        if (e.shiftKey && handle.length === 2) {
          const factor = Math.max(fx, fy);
          fx = factor;
          fy = factor;
        }
        shiftX = ((left + right) / 2) - drawing.centerX;
        shiftY = ((top + bottom) / 2) - drawing.centerY;
        drawing.originals.forEach(({ id, transform }) => {
          const originX = transform.originX || 0;
          const originY = transform.originY || 0;
          const oldCenterX = originX + (transform.x || 0);
          const oldCenterY = originY + (transform.y || 0);
          const nextCenterX = drawing.centerX + (oldCenterX - drawing.centerX) * fx + shiftX;
          const nextCenterY = drawing.centerY + (oldCenterY - drawing.centerY) * fy + shiftY;
          canvasObj.updateElement(id, {
            transform: {
              scaleX: (transform.scaleX ?? 1) * fx,
              scaleY: (transform.scaleY ?? 1) * fy,
              x: nextCenterX - originX,
              y: nextCenterY - originY,
            },
          });
        });
      }
      if (!drawing.moved) setDrawing((d) => (d ? { ...d, moved: true } : d));
      sync();
    }
  };

const onMouseUp = () => {
    if (drawing?.type === 'poly') return;
    if (drawing?.type === 'panPending') {
      if (activeTool === 'select') {
        const id = drawing.targetId;
        const element = canvasObj.elements.find((el) => el.id === id);
        if (element && !element.locked) selectElement(id, true);
        else if (!id) selectElement(null);
      }
      setDrawing(null);
      return;
    }
    if (drawing?.type === 'pan') { setDrawing(null); return; }
    if (drawing && (drawing.moved || drawing.type === 'draw')) pushHistory({ coalesce: drawing.type === 'transform' });
    setDrawing(null);
  };

  return { onMouseDown, onMouseMove, onMouseUp };
}
