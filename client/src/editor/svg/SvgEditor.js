import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../api/client';
import History from '../core/History';
import {
  downloadBlob,
  exportPdf,
  exportProject,
  exportRaster,
  readImageFile,
  createRasterImageElement,
  traceRasterToElements,
} from './svgExport';
import { ImportPreviewDialog, NewDocumentDialog, TraceDialog } from './SvgDialogs';
import SvgLayersPanel from './SvgLayersPanel';
import SvgPropertiesPanel from './SvgPropertiesPanel';
import { renderSvgDocument } from './SvgShapeRenderer';
import SvgToolbar from './SvgToolbar';
import SvgTopBar from './SvgTopBar';
import { loadSvgFile, loadVdrawFile, parseSvgText } from './svgImport';
import { makeCircularTextPath, textToPathData } from './svgText';
import { replaceLightDarkColors, shapeToPathD } from './svgUtils';
import { useSvgKeyboard } from './useSvgKeyboard';
import {
  SHAPE_TOOLS,
  createShapeElement,
  getSvgPoint,
  updateShapeDuringDraw,
} from './svgUtils';

const HANDLES = [
  ['nw', 0, 0], ['n', 0.5, 0], ['ne', 1, 0],
  ['e', 1, 0.5], ['se', 1, 1], ['s', 0.5, 1],
  ['sw', 0, 1], ['w', 0, 0.5],
];

export default function SvgEditor({ factory, work, onSave, onAutosaveData }) {
  const [canvasObj] = useState(() => factory.getCanvas());
  const [toolBar] = useState(() => factory.getToolBar());
  const [activeTool, setActiveTool] = useState('select');
  const [, forceRender] = useState(0);
  const [elements, setElements] = useState([]);
  const [layers, setLayers] = useState([]);
  const [groups, setGroups] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [status, setStatus] = useState('');
  const [docSize, setDocSize] = useState({ width: 800, height: 600, unit: 'px' });
  const [view, setView] = useState({ x: 0, y: 0, zoom: 1 });
  const [drawing, setDrawing] = useState(null);
  const [showLayers, setShowLayers] = useState(false);
  const [historyFlags, setHistoryFlags] = useState({ undo: false, redo: false });
  const [selectionBounds, setSelectionBounds] = useState(null);
  const [dialog, setDialog] = useState(null);

  const svgRef = useRef(null);
  const fileInputRef = useRef(null);
  const imageInputRef = useRef(null);
  const historyRef = useRef(new History(11)); // 10 undo steps + current state
  const panKeyRef = useRef(false);

  const snapshot = useCallback(() => JSON.stringify(canvasObj.toJSON()), [canvasObj]);

  const sync = useCallback(() => {
    syncTextPathHelpers();
    setElements([...canvasObj.elements]);
    setLayers([...canvasObj.layers]);
    setGroups([...canvasObj.groups]);
    setSelectedId(canvasObj.selectedId);
    setSelectedIds([...canvasObj.selectedIds]);
    forceRender((value) => value + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasObj]);

  const refreshHistoryFlags = useCallback(() => {
    setHistoryFlags({ undo: historyRef.current.canUndo(), redo: historyRef.current.canRedo() });
  }, []);

  const pushHistory = useCallback((opts = {}) => {
    historyRef.current.push(snapshot(), { coalesceMs: opts.coalesce ? 400 : 0 });
    refreshHistoryFlags();
  }, [refreshHistoryFlags, snapshot]);

  const restoreSnapshot = useCallback((snap) => {
    canvasObj.fromJSON(JSON.parse(snap));
    setDocSize({ width: canvasObj.width, height: canvasObj.height, unit: canvasObj.unit });
    sync();
  }, [canvasObj, sync]);

  useEffect(() => {
    const loadInitial = () => {
      let loaded = false;
      if (work?.content) {
        try {
          canvasObj.fromJSON(JSON.parse(work.content));
          loaded = true;
        } catch (e) {
          if (typeof work.content === 'string' && work.content.includes('<svg')) {
            const parsed = parseSvgText(work.content, { filename: work.title || 'drawing.svg' });
            canvasObj.fromJSON(parsed.project);
            loaded = true;
          } else {
            console.error('Failed to parse SVG work content:', e);
          }
        }
      }
      if (!loaded) {
        try {
          const meta = typeof work?.metadata === 'string' ? JSON.parse(work.metadata) : work?.metadata;
          const w = Number(meta?.width);
          const h = Number(meta?.height);
          const unit = meta?.unit === 'mm' ? 'mm' : 'px';
          if (Number.isFinite(w) && w > 0 && Number.isFinite(h) && h > 0) {
            canvasObj.newDocument(w, h, unit);
          }
        } catch (e) {
          console.error('Failed to apply work metadata:', e);
        }
      }
      setDocSize({ width: canvasObj.width, height: canvasObj.height, unit: canvasObj.unit });
      setView({ x: 0, y: 0, zoom: 1 });
      sync();
      historyRef.current.reset(snapshot());
      refreshHistoryFlags();
    };
    loadInitial();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!onAutosaveData) return;
    onAutosaveData(async () => new Blob([snapshot()], { type: 'application/json' }));
  }, [onAutosaveData, snapshot]);

  useEffect(() => {
    const isTyping = (el) => el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
    const onKeyDown = (e) => { if ((e.ctrlKey || e.metaKey) && !isTyping(e.target)) panKeyRef.current = true; };
    const onKeyUp = (e) => { if (!e.ctrlKey && !e.metaKey) panKeyRef.current = false; };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => { window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp); };
  }, []);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      const pt = getSvgPoint(svg, e.clientX, e.clientY);
      const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
      setView((v) => {
        const nextZoom = Math.min(20, Math.max(0.2, v.zoom * factor));
        const ratio = v.zoom / nextZoom;
        return { zoom: nextZoom, x: pt.x - (pt.x - v.x) * ratio, y: pt.y - (pt.y - v.y) * ratio };
      });
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, []);

  const selected = elements.find((el) => el.id === selectedId) || null;
  const selectedElements = elements.filter((el) => selectedIds.includes(el.id));

  const getSelectionBounds = useCallback(() => {
    const svg = svgRef.current;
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
  }, [selectedIds]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setSelectionBounds(getSelectionBounds()));
    return () => cancelAnimationFrame(frame);
  }, [elements, selectedIds, getSelectionBounds]);

  const undo = useCallback(() => {
    const prev = historyRef.current.undo();
    if (!prev) return;
    restoreSnapshot(prev);
    setStatus('Отмена');
    refreshHistoryFlags();
  }, [refreshHistoryFlags, restoreSnapshot]);

  const redo = useCallback(() => {
    const next = historyRef.current.redo();
    if (!next) return;
    restoreSnapshot(next);
    setStatus('Повтор');
    refreshHistoryFlags();
  }, [refreshHistoryFlags, restoreSnapshot]);

  const deleteSelected = useCallback(() => {
    if (!selectedIds.length) return;
    canvasObj.removeElements(selectedIds);
    sync();
    pushHistory();
    setStatus('Удалено');
  }, [canvasObj, pushHistory, selectedIds, sync]);

  const nudgeSelected = useCallback((dx, dy, rotate = 0, scaleMul = 1) => {
    if (!selectedIds.length) return false;
    selectedIds.forEach((id) => {
      const element = canvasObj.elements.find((el) => el.id === id);
      if (!element || element.locked) return;
      const t = element.transform || {};
      const patch = { transform: {} };
      if (dx || dy) {
        patch.transform.x = (t.x || 0) + dx;
        patch.transform.y = (t.y || 0) + dy;
      }
      if (rotate) patch.transform.rotate = (t.rotate || 0) + rotate;
      if (scaleMul !== 1) {
        patch.transform.scaleX = (t.scaleX ?? 1) * scaleMul;
        patch.transform.scaleY = (t.scaleY ?? 1) * scaleMul;
      }
      canvasObj.updateElement(id, patch);
    });
    sync();
    pushHistory({ coalesce: true });
    return true;
  }, [canvasObj, pushHistory, selectedIds, sync]);

  const saveServer = useCallback(async () => {
    if (!onSave) return;
    try {
      await onSave(new Blob([snapshot()], { type: 'application/json' }), 'application/json');
      setStatus('Сохранено');
    } catch (e) {
      console.error('SVG save failed:', e);
      alert(e.message);
    }
  }, [onSave, snapshot]);

  useSvgKeyboard({
    selectedId,
    setActiveTool,
    undo,
    redo,
    deleteSelected,
    nudgeSelected,
    save: saveServer,
  });


  const selectElement = (id, additive = false) => {
    if (!additive) {
      canvasObj.setSelection(id ? [id] : []);
    } else if (id) {
      const next = canvasObj.selectedIds.includes(id)
        ? canvasObj.selectedIds.filter((item) => item !== id)
        : [...canvasObj.selectedIds, id];
      canvasObj.setSelection(next);
    }
    sync();
  };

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

  function syncTextPathHelpers() {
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
  };

  const commit = (coalesce = false) => {
    syncTextPathHelpers();
    sync();
    pushHistory({ coalesce });
  };

  const finishPoly = useCallback(() => {
    if (drawing?.type !== 'poly') return;
    let pts = drawing.points || [];
    if (pts.length > 1) {
      const a = pts[pts.length - 1];
      const b = pts[pts.length - 2];
      if (Math.hypot(a.x - b.x, a.y - b.y) < 1) pts = pts.slice(0, -1);
    }
    if (pts.length < 2) {
      canvasObj.removeElement(drawing.id);
      setDrawing(null);
      sync();
      return;
    }
    canvasObj.updateElement(drawing.id, { attrs: { points: pts.map((p) => `${p.x},${p.y}`).join(' ') } });
    setDrawing(null);
    sync();
    pushHistory();
  }, [canvasObj, drawing, pushHistory, sync]);

  const cancelPoly = useCallback(() => {
    if (drawing?.type !== 'poly') return;
    canvasObj.removeElement(drawing.id);
    setDrawing(null);
    sync();
  }, [canvasObj, drawing, sync]);
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT' || e.target.isContentEditable)) return;
      if (e.key === 'Enter' && drawing?.type === 'poly') { e.preventDefault(); finishPoly(); }
      if (e.key === 'Escape' && drawing?.type === 'poly') { e.preventDefault(); cancelPoly(); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawing, finishPoly, cancelPoly]);

  const updateSelectedAttr = (keyOrPatch, value) => {
    if (!selected) return;
    const patch = typeof keyOrPatch === 'string' ? { [keyOrPatch]: value } : keyOrPatch;
    canvasObj.updateElement(selected.id, { attrs: patch });
    commit(true);
  };

  const updateSelectedTransform = (keyOrPatch, value) => {
    if (!selected) return;
    const patch = typeof keyOrPatch === 'string' ? { [keyOrPatch]: Number(value) || 0 } : keyOrPatch;
    canvasObj.updateElement(selected.id, { transform: patch });
    commit(true);
  };

  const addLayer = () => {
    canvasObj.addLayer();
    setStatus('Добавлен слой');
    commit();
  };

  const removeLayer = (id) => {
    canvasObj.removeLayer(id);
    commit();
  };

  const moveLayer = (id, direction) => {
    canvasObj.moveLayer(id, direction);
    commit();
  };

  const renameLayer = (id, name) => {
    const layer = canvasObj.layers.find((item) => item.id === id);
    if (!layer) return;
    layer.name = name;
    commit(true);
  };

  const toggleLayerFlag = (id, key) => {
    const layer = canvasObj.layers.find((item) => item.id === id);
    if (!layer) return;
    layer[key] = !layer[key];
    commit();
  };

  const selectLayer = (id) => {
    canvasObj.activeLayerId = id;
    commit();
  };

  const renameGroup = (id, name) => {
    const group = canvasObj.groups.find((item) => item.id === id);
    if (!group) return;
    group.name = name;
    commit(true);
  };

  const toggleGroupFlag = (id, key) => {
    const group = canvasObj.groups.find((item) => item.id === id);
    if (!group) return;
    group[key] = !group[key];
    commit();
  };

  const ungroup = (id) => {
    const groupId = id || selected?.groupId;
    if (!groupId) return;
    canvasObj.ungroup(groupId);
    setStatus('Группа разгруппирована');
    commit();
  };

  const groupSelected = () => {
    if (selectedIds.length < 2) return;
    const group = canvasObj.addGroup(null, selectedIds);
    setStatus(`Создана ${group.name}`);
    commit();
  };

  const getElementCenterForAlign = (element) => {
    const t = element.transform || {};
    return { x: (t.originX || 0) + (t.x || 0), y: (t.originY || 0) + (t.y || 0) };
  };

  const setElementCenter = (element, x, y) => {
    canvasObj.updateElement(element.id, {
      transform: { x: x - (element.transform?.originX || 0), y: y - (element.transform?.originY || 0) },
    });
  };

  const alignSelected = (mode) => {
    const items = canvasObj.getSelectedElements();
    if (items.length < 2) return;
    const bounds = items.map((element) => {
      const node = Array.from(svgRef.current?.querySelectorAll('[data-id]') || [])
        .find((item) => item.getAttribute('data-id') === element.id);
      if (!node) return null;
      const rect = node.getBoundingClientRect();
      const a = getSvgPoint(svgRef.current, rect.left, rect.top);
      const b = getSvgPoint(svgRef.current, rect.right, rect.bottom);
      return { element, x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), right: Math.max(a.x, b.x), bottom: Math.max(a.y, b.y) };
    }).filter(Boolean);
    if (bounds.length < 2) return;
    const minX = Math.min(...bounds.map((item) => item.x));
    const maxX = Math.max(...bounds.map((item) => item.right));
    const minY = Math.min(...bounds.map((item) => item.y));
    const maxY = Math.max(...bounds.map((item) => item.bottom));
    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;

    items.forEach((element) => {
      const box = bounds.find((item) => item.element.id === element.id);
      if (!box) return;
      const center = getElementCenterForAlign(element);
      let x = center.x; let y = center.y;
      if (mode === 'left') x = center.x + (minX - box.x);
      if (mode === 'right') x = center.x + (maxX - box.right);
      if (mode === 'hcenter') x = midX - (box.right - box.x) / 2 + (center.x - box.x);
      if (mode === 'top') y = center.y + (minY - box.y);
      if (mode === 'bottom') y = center.y + (maxY - box.bottom);
      if (mode === 'vcenter') y = midY - (box.bottom - box.y) / 2 + (center.y - box.y);
      setElementCenter(element, x, y);
    });
    commit();
  };

  const distributeSelected = (axis) => {
    const items = canvasObj.getSelectedElements();
    if (items.length < 3) return;
    const centers = items.map((element) => getElementCenterForAlign(element));
    const key = axis === 'hdist' ? 'x' : 'y';
    const sorted = items.map((element, index) => ({ element, center: centers[index][key] })).sort((a, b) => a.center - b.center);
    const first = sorted[0].center;
    const last = sorted[sorted.length - 1].center;
    const step = (last - first) / (sorted.length - 1);
    sorted.forEach((item, index) => {
      const center = getElementCenterForAlign(item.element);
      if (key === 'x') setElementCenter(item.element, first + step * index, center.y);
      else setElementCenter(item.element, center.x, first + step * index);
    });
    commit();
  };

  const applyDef = (type, def) => {
    const key = type === 'gradient' ? 'gradients' : 'filters';
    const saved = def.id && (canvasObj.defs[key] || []).some((item) => item.id === def.id)
      ? canvasObj.updateDef(type, def.id, def)
      : canvasObj.addDef(type, def);
    if (selected && type === 'gradient') canvasObj.updateElement(selected.id, { attrs: { fill: `url(#${saved.id})` } });
    setStatus(type === 'gradient' ? 'Градиент применён' : 'Определение применено');
    commit();
  };

  const onToggleElementFlag = (id, flag) => {
    const el = canvasObj.getElement(id);
    if (!el) return;
    const nextValue = flag === 'visible' ? el.visible === false : !el.locked;
    canvasObj.updateElement(id, { [flag]: nextValue });
    commit();
  };

  const onSelectGroup = (groupId) => {
    const ids = canvasObj.elements.filter((el) => el.groupId === groupId).map((el) => el.id);
    if (ids.length) {
      canvasObj.setSelection(ids);
      sync();
    }
  };

  const onTextToPath = async () => {
    if (!selected || selected.type !== 'text') return;
    if (selected.textPath?.href) {
      setStatus('Сначала снимите привязку к пути, затем преобразуйте в контуры');
      alert('Текст по пути нельзя напрямую преобразовать в контуры. Снимите привязку к пути («Обычный текст») или экспортируйте результат через SVG/PDF.');
      return;
    }
    setStatus('Преобразование текста в контуры…');
    try {
      const d = await textToPathData(selected.text, {
        x: Number(selected.attrs.x) || 0,
        y: Number(selected.attrs.y) || 0,
        fontSize: Number(selected.attrs.fontSize) || 24,
        fontFamily: selected.attrs.fontFamily || 'Roboto',
        letterSpacing: Number(selected.attrs.letterSpacing) || 0,
        textAlign: selected.attrs.textAlign || 'start',
      });
      if (!d) return;
      const path = canvasObj.addElement({
        type: 'path',
        layer: selected.layer,
        groupId: selected.groupId,
        attrs: {
          d,
          fill: selected.attrs.fill || '#d4d4d4',
          stroke: selected.attrs.stroke || 'none',
          strokeWidth: selected.attrs.strokeWidth ?? 1,
        },
        transform: { ...selected.transform },
        name: 'Текстовые контуры',
      });
      canvasObj.removeElement(selected.id);
      canvasObj.setSelection([path.id]);
      setStatus('Текст преобразован в контуры');
      commit();
    } catch (e) {
      console.error(e);
      setStatus('Не удалось преобразовать текст');
      alert(e.message);
    }
  };

  const onCircularText = (radiusInput) => {
    if (!selected || selected.type !== 'text') {
      setStatus('Выберите текстовый элемент');
      return;
    }
    const radius = Math.max(20, Number(radiusInput) || Math.min(docSize.width, docSize.height) / 4);
    const cx = Number(selected.attrs.x) || docSize.width / 2;
    const cy = Number(selected.attrs.y) || docSize.height / 2;
    const d = makeCircularTextPath(cx, cy, radius);
    const prevHref = selected.textPath?.href || '';
    const prevHelper = prevHref.startsWith('#')
      ? canvasObj.elements.find((el) => `#${el.id}` === prevHref && el.helper && el.helperFor === selected.id)
      : null;
    const circleHelper = prevHelper && !prevHelper.helperTarget
      ? prevHelper
      : canvasObj.elements.find((el) => el.helper && el.helperFor === selected.id && !el.helperTarget);

    let helper = circleHelper;
    if (helper) {
      canvasObj.updateElement(helper.id, {
        attrs: { ...helper.attrs, d, fill: 'none', stroke: 'none' },
        transform: { originX: cx, originY: cy },
        layer: selected.layer || helper.layer,
      });
    } else {
      if (prevHelper) canvasObj.removeElement(prevHelper.id);
      helper = canvasObj.addElement({
        type: 'path',
        layer: selected.layer || canvasObj.activeLayerId,
        attrs: { d, fill: 'none', stroke: 'none' },
        transform: { originX: cx, originY: cy },
        helper: true,
        helperFor: selected.id,
        name: 'Окружность для текста',
      });
    }

    canvasObj.updateElement(selected.id, {
      textPath: { href: `#${helper.id}`, startOffset: selected.textPath?.startOffset || '0%' },
    });
    setStatus(`Текст размещён по окружности (R=${Math.round(radius)})`);
    commit();
  };

  const onTextPathChange = (href, startOffset) => {
    if (!selected || selected.type !== 'text') return;

    // Удаляем предыдущий автосозданный helper для этого текста, если он больше не нужен.
    const prevHref = selected.textPath?.href || '';
    const prevHelper = prevHref.startsWith('#')
      ? canvasObj.elements.find((el) => `#${el.id}` === prevHref && el.helper && el.helperFor === selected.id)
      : null;

    if (!href) {
      if (prevHelper) canvasObj.removeElement(prevHelper.id);
      canvasObj.updateElement(selected.id, { textPath: null });
      commit();
      return;
    }

    const targetId = href.replace(/^#/, '');
    const target = canvasObj.getElement(targetId);
    if (!target) return;

    let pathHref = href;
    if (target.type !== 'path') {
      const d = shapeToPathD(target);
      if (!d) {
        setStatus('Не удалось привязать текст к выбранной фигуре');
        return;
      }
      if (prevHelper) {
        canvasObj.updateElement(prevHelper.id, {
          attrs: { d, fill: 'none', stroke: 'none' },
          transform: { ...target.transform },
          layer: target.layer || selected.layer,
          helperTarget: targetId,
        });
        pathHref = `#${prevHelper.id}`;
      } else {
        const helper = canvasObj.addElement({
          type: 'path',
          layer: target.layer || selected.layer,
          attrs: { d, fill: 'none', stroke: 'none' },
          transform: { ...target.transform },
          helper: true,
          helperFor: selected.id,
          helperTarget: targetId,
          name: 'Путь для текста',
        });
        pathHref = `#${helper.id}`;
      }
    } else if (prevHelper && prevHelper.id !== target.id) {
      canvasObj.removeElement(prevHelper.id);
    }

    canvasObj.updateElement(selected.id, {
      textPath: { href: pathHref, startOffset: startOffset || '0%' },
    });
    setStatus('Текст привязан к пути');
    commit();
  };

  const addTextOnPath = (targetElement) => {
    const target = targetElement || selected;
    if (!target) return;
    const d = shapeToPathD(target);
    if (!d) {
      setStatus('Выбранный объект нельзя использовать как путь');
      return;
    }
    const textValue = prompt('Введите текст', 'Текст по пути');
    if (textValue == null) return;

    const textEl = canvasObj.addElement({
      type: 'text',
      layer: target.layer || canvasObj.activeLayerId,
      attrs: { fill: '#d4d4d4', stroke: 'none', x: 0, y: 0, fontSize: 24, fontFamily: 'Roboto', textAlign: 'start', letterSpacing: 0 },
      text: textValue || 'Текст',
      name: 'Текст по пути',
    });

    let pathHref = `#${target.id}`;
    if (target.type !== 'path') {
      const helper = canvasObj.addElement({
        type: 'path',
        layer: target.layer || canvasObj.activeLayerId,
        attrs: { d, fill: 'none', stroke: 'none' },
        transform: { ...target.transform },
        helper: true,
        helperFor: textEl.id,
        helperTarget: target.id,
        name: 'Путь для текста',
      });
      pathHref = `#${helper.id}`;
    }

    canvasObj.updateElement(textEl.id, { textPath: { href: pathHref, startOffset: '0%' } });
    canvasObj.setSelection([textEl.id]);
    setStatus('Текст добавлен по контуру');
    commit();
  };

  const exportSvg = async () => {
    const title = work?.title || 'drawing';
    try {
      const svg = await api.post('/svg/export', { project: canvasObj.toJSON(), title });
      if (typeof svg === 'string' && svg.includes('<svg')) {
        downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), `${title}.svg`);
        setStatus('SVG экспортирован');
        return;
      }
      throw new Error('Некорректный ответ сервера');
    } catch (e) {
      console.error('Server SVG export failed, using local fallback:', e);
      const svg = canvasObj.toSVGString();
      downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), `${title}.svg`);
      setStatus('SVG экспортирован локально');
    }
  };

  const doExportRaster = async (format) => {
    try {
      const markup = replaceLightDarkColors(canvasObj.toSVGString());
      const blob = await exportRaster(markup, work?.title || 'drawing', format, {
        background: format === 'image/jpeg' ? '#ffffff' : 'transparent',
        scale: 2,
      });
      setStatus(`Экспорт ${format.split('/')[1].toUpperCase()} готов`);
      return blob;
    } catch (e) {
      console.error(e);
      alert(e.message);
      return null;
    }
  };

  const doExportPdf = async () => {
    try {
      const markup = replaceLightDarkColors(canvasObj.toSVGString());
      const doc = new DOMParser().parseFromString(markup, 'image/svg+xml');
      const svgEl = doc.querySelector('parsererror') ? svgRef.current : doc.documentElement;
      await exportPdf(svgEl, work?.title || 'drawing', { width: canvasObj.width, height: canvasObj.height, unit: canvasObj.unit });
      setStatus('PDF экспортирован');
    } catch (e) {
      console.error(e);
      alert(e.message);
    }
  };

  const onImportFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      if (file.name.toLowerCase().endsWith('.vdraw')) {
        const project = await loadVdrawFile(file);
        canvasObj.fromJSON(project);
        setDocSize({ width: canvasObj.width, height: canvasObj.height, unit: canvasObj.unit });
        sync();
        pushHistory();
        setStatus('Проект загружен');
        return;
      }
      const result = await loadSvgFile(file);
      setDialog({ type: 'import', ...result, fileName: file.name });
    } catch (err) {
      console.error(err);
      alert('Ошибка импорта: ' + err.message);
    }
  };

  const confirmImport = () => {
    if (!dialog?.project) return;
    canvasObj.fromJSON(dialog.project);
    setDocSize({ width: canvasObj.width, height: canvasObj.height, unit: canvasObj.unit });
    setView({ x: 0, y: 0, zoom: 1 });
    sync();
    pushHistory();
    setDialog(null);
    setStatus('SVG импортирован');
  };

  const onInsertImage = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const image = await readImageFile(file);
      const element = createRasterImageElement(image.dataUrl, image.width, image.height, canvasObj.activeLayerId, image.name, {
        targetWidth: canvasObj.width,
        targetHeight: canvasObj.height,
      });
      canvasObj.addElement(element);
      canvasObj.setSelection([element.id]);
      setStatus('Изображение вставлено');
      commit();
    } catch (err) {
      console.error(err);
      alert(err.message);
    }
  };

  const onTrace = async (file, options) => {
    try {
      setStatus('Трассировка изображения…');
      console.info('[trace] readImageFile...');
      const image = await readImageFile(file);
      console.info('[trace] image loaded', { width: image.width, height: image.height });
      const traced = await traceRasterToElements(image.dataUrl, {
        ...options,
        targetWidth: canvasObj.width,
        targetHeight: canvasObj.height,
      });
      traced.forEach((element) => canvasObj.addElement({ ...element, layer: canvasObj.activeLayerId }));
      if (traced.length) canvasObj.setSelection(traced.map((element) => element.id));
      setDialog(null);
      setStatus(`Трассировано контуров: ${traced.length}`);
      commit();
    } catch (err) {
      console.error(err);
      alert(err.message);
    }
  };

  const applyNewDocument = ({ width, height, unit }) => {
    canvasObj.newDocument(width, height, unit);
    setDocSize({ width, height, unit });
    setView({ x: 0, y: 0, zoom: 1 });
    sync();
    pushHistory();
    setDialog(null);
    setStatus('Создан новый холст');
  };

  const applyResizeDocument = ({ width, height, unit }) => {
    canvasObj.width = width;
    canvasObj.height = height;
    canvasObj.unit = unit;
    setDocSize({ width, height, unit });
    sync();
    pushHistory();
    setDialog(null);
    setStatus('Размер холста изменён');
  };

  const handleSelectionBounds = () => {
    if (!selectionBounds) return null;
    return {
      ...selectionBounds,
      handles: HANDLES.map(([name, fx, fy]) => ({ name, x: selectionBounds.x + selectionBounds.width * fx, y: selectionBounds.y + selectionBounds.height * fy })),
      rotateX: selectionBounds.x + selectionBounds.width / 2,
      rotateY: selectionBounds.y - 24,
    };
  };

  const bounds = handleSelectionBounds();

  return (
    <div className="editor-layout">
      <SvgToolbar
        tools={toolBar.getTools()}
        activeTool={activeTool}
        onSelectTool={setActiveTool}
      />

      <div className="editor-center">
        <SvgTopBar
          docSize={docSize}
          onNew={() => setDialog({ type: 'new' })}
          onResize={() => setDialog({ type: 'resize' })}
          onImportClick={() => fileInputRef.current?.click()}
          onExportSvg={exportSvg}
          onExportPdf={doExportPdf}
          onExportRaster={doExportRaster}
          onExportProject={() => exportProject(canvasObj.toJSON(), work?.title || 'drawing')}
          onInsertImageClick={() => imageInputRef.current?.click()}
          onTraceClick={() => setDialog({ type: 'trace' })}
          onUndo={undo}
          onRedo={redo}
          canUndo={historyFlags.undo}
          canRedo={historyFlags.redo}
        />

          <svg
            ref={svgRef}
            viewBox={`${view.x} ${view.y} ${docSize.width / view.zoom} ${docSize.height / view.zoom}`}
            preserveAspectRatio="xMidYMid meet"
            style={{ flex: '1 1 0', minHeight: 0, width: '100%', background: '#202020', border: '1px solid var(--border)', display: 'block', cursor: drawing?.type === 'pan' ? 'grab' : undefined }}
            onMouseDown={onMouseDown}
            onMouseMove={onMouseMove}
            onMouseUp={onMouseUp}
            onMouseLeave={onMouseUp}
            onDoubleClick={(e) => { if (drawing?.type === 'poly') { e.preventDefault(); finishPoly(); } }}
            onContextMenu={(e) => { if (drawing?.type === 'poly') { e.preventDefault(); finishPoly(); } }}
          >
            <rect x={0} y={0} width={docSize.width} height={docSize.height} fill="#262626" stroke="#3a3a3a" strokeWidth={1} />
            {renderSvgDocument(canvasObj, activeTool, selectedIds)}
            {bounds && activeTool === 'select' && (
              <g className="no-draw">
                <rect
                  x={bounds.x}
                  y={bounds.y}
                  width={bounds.width}
                  height={bounds.height}
                  fill="none"
                  stroke="#7ec8ff"
                  strokeWidth={1}
                  strokeDasharray="4 3"
                  pointerEvents="none"
                />
                <line x1={bounds.rotateX} y1={bounds.y} x2={bounds.rotateX} y2={bounds.rotateY} stroke="#7ec8ff" strokeWidth={1} pointerEvents="none" />
                <circle className="svg-handle rotate" cx={bounds.rotateX} cy={bounds.rotateY} r={5} data-handle="rotate" style={{ cursor: 'grab' }} />
                {bounds.handles.map((handle) => (
                  <rect
                    key={handle.name}
                    className="svg-handle"
                    x={handle.x - 4}
                    y={handle.y - 4}
                    width={8}
                    height={8}
                    data-handle={handle.name}
                    style={{ cursor: `${handle.name}-resize` }}
                  />
                ))}
              </g>
            )}
          </svg>

        <SvgLayersPanel
          layers={layers}
          groups={groups}
          elements={elements}
          selectedIds={selectedIds}
          activeLayerId={canvasObj.activeLayerId}
          collapsed={!showLayers}
          onToggleCollapsed={() => setShowLayers((value) => !value)}
          onAddLayer={addLayer}
          onRemoveLayer={removeLayer}
          onMoveLayer={moveLayer}
          onRenameLayer={renameLayer}
          onToggleLayerFlag={toggleLayerFlag}
          onSelectLayer={selectLayer}
          onSelectElement={selectElement}
          onToggleElementFlag={onToggleElementFlag}
          onRenameGroup={renameGroup}
          onToggleGroupFlag={toggleGroupFlag}
          onUngroup={ungroup}
          onSelectGroup={onSelectGroup}
        />

        <div className="statusbar">
          {status}{status ? ' | ' : ''}{activeTool}
          {selectedId ? ` | выделено: ${selectedIds.length}` : ''}
        </div>
      </div>

      <SvgPropertiesPanel
        selected={selected}
        selectedElements={selectedElements}
        canvas={canvasObj}
        onAttrChange={updateSelectedAttr}
        onTransformChange={updateSelectedTransform}
        onTextChange={(text) => {
          if (!selected) return;
          canvasObj.updateElement(selected.id, { text });
          commit(true);
        }}
        onFlipH={() => {
          if (!selected) return;
          canvasObj.updateElement(selected.id, { transform: { scaleX: -(selected.transform?.scaleX ?? 1) } });
          commit();
        }}
        onFlipV={() => {
          if (!selected) return;
          canvasObj.updateElement(selected.id, { transform: { scaleY: -(selected.transform?.scaleY ?? 1) } });
          commit();
        }}
        onDelete={deleteSelected}
        onGroup={groupSelected}
        onUngroup={() => ungroup()}
        onAlign={alignSelected}
        onDistribute={distributeSelected}

        onGradientSave={(def) => applyDef('gradient', def)}

        onEffectsSave={(effects) => {
          if (!selected) return;
          canvasObj.updateElement(selected.id, { effects });
          setStatus('Эффекты применены');
          commit();
        }}
        onAnimationsSave={(animations) => {
          if (!selected) return;
          canvasObj.updateElement(selected.id, { animations });
          setStatus('Анимация применена');
          commit();
        }}
        onTextToPath={onTextToPath}
        onCircularText={onCircularText}
        onTextPathChange={onTextPathChange}
        onAddTextOnPath={addTextOnPath}
      />

      <input ref={fileInputRef} className="d-none" type="file" accept=".svg,.vdraw,image/svg+xml,application/json" onChange={onImportFile} />
      <input ref={imageInputRef} className="d-none" type="file" accept="image/*" onChange={onInsertImage} />

      {dialog?.type === 'new' && (
        <NewDocumentDialog initial={docSize} onSubmit={applyNewDocument} onClose={() => setDialog(null)} />
      )}
      {dialog?.type === 'resize' && (
        <NewDocumentDialog initial={docSize} title="Размер холста" submitLabel="Применить" onSubmit={applyResizeDocument} onClose={() => setDialog(null)} />
      )}
      {dialog?.type === 'import' && (
        <ImportPreviewDialog
          fileName={dialog.fileName}
          previewMarkup={dialog.previewMarkup}
          warnings={dialog.warnings}
          onConfirm={confirmImport}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.type === 'trace' && (
        <TraceDialog onTrace={onTrace} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}
