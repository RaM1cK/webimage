import { useCallback, useRef, useState } from 'react';
import History from '../../core/History';

export function useSvgEditorHistory({ canvasObj, snapshot, sync, setDocSize, setStatus, onSave, selectedIds }) {
  const historyRef = useRef(new History(11)); // 10 undo steps + current state
  const [historyFlags, setHistoryFlags] = useState({ undo: false, redo: false });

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
  }, [canvasObj, setDocSize, sync]);

  const undo = useCallback(() => {
    const prev = historyRef.current.undo();
    if (!prev) return;
    restoreSnapshot(prev);
    setStatus('Отмена');
    refreshHistoryFlags();
  }, [refreshHistoryFlags, restoreSnapshot, setStatus]);

  const redo = useCallback(() => {
    const next = historyRef.current.redo();
    if (!next) return;
    restoreSnapshot(next);
    setStatus('Повтор');
    refreshHistoryFlags();
  }, [refreshHistoryFlags, restoreSnapshot, setStatus]);

  const deleteSelected = useCallback(() => {
    if (!selectedIds.length) return;
    canvasObj.removeElements(selectedIds);
    sync();
    pushHistory();
    setStatus('Удалено');
  }, [canvasObj, pushHistory, selectedIds, setStatus, sync]);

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
  }, [onSave, setStatus, snapshot]);

  return {
    historyRef,
    historyFlags,
    refreshHistoryFlags,
    pushHistory,
    restoreSnapshot,
    undo,
    redo,
    deleteSelected,
    nudgeSelected,
    saveServer,
  };
}
