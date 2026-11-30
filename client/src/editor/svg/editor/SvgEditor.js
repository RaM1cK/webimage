import React, { useCallback, useEffect, useRef, useState } from 'react';
import { exportProject } from '../svgExport';
import { ImportPreviewDialog, NewDocumentDialog, TraceDialog } from '../dialogs/SvgDialogs';
import SvgLayersPanel from '../SvgLayersPanel';
import SvgPropertiesPanel from '../SvgPropertiesPanel';
import { renderSvgDocument } from '../SvgShapeRenderer';
import SvgToolbar from '../SvgToolbar';
import SvgTopBar from '../SvgTopBar';
import { parseSvgText } from '../import/svgImport';
import { useSvgKeyboard } from '../hooks/useSvgKeyboard';
import { buildSelectionBounds, syncTextPathHelpers } from './svgEditorHelpers';
import { createPointerHandlers } from './svgEditorPointer';
import { createEditorActions } from './svgEditorActions';
import { useSvgEditorHistory } from '../hooks/useSvgEditorHistory';
import { useSvgViewport } from '../hooks/useSvgViewport';
import { useSvgSelectionBounds } from '../hooks/useSvgSelectionBounds';
import { useSvgPolylineKeys } from '../hooks/useSvgPolylineKeys';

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
  const [dialog, setDialog] = useState(null);

  const svgRef = useRef(null);
  const fileInputRef = useRef(null);
  const imageInputRef = useRef(null);
  const panKeyRef = useRef(false);

  const snapshot = useCallback(() => JSON.stringify(canvasObj.toJSON()), [canvasObj]);

  const sync = useCallback(() => {
    syncTextPathHelpers(canvasObj);
    setElements([...canvasObj.elements]);
    setLayers([...canvasObj.layers]);
    setGroups([...canvasObj.groups]);
    setSelectedId(canvasObj.selectedId);
    setSelectedIds([...canvasObj.selectedIds]);
    forceRender((value) => value + 1);
  }, [canvasObj]);

  const {
    historyRef,
    historyFlags,
    refreshHistoryFlags,
    pushHistory,
    undo,
    redo,
    deleteSelected,
    nudgeSelected,
    saveServer,
  } = useSvgEditorHistory({
    canvasObj,
    snapshot,
    sync,
    setDocSize,
    setStatus,
    onSave,
    selectedIds,
  });

  useSvgViewport(svgRef, setView, panKeyRef);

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

  const selected = elements.find((el) => el.id === selectedId) || null;
  const selectedElements = elements.filter((el) => selectedIds.includes(el.id));
  const { selectionBounds, getSelectionBounds } = useSvgSelectionBounds(svgRef, selectedIds, elements);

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

  const { onMouseDown, onMouseMove, onMouseUp } = createPointerHandlers({
    canvasObj,
    svgRef,
    activeTool,
    drawing,
    view,
    selectedIds,
    panKeyRef,
    setDrawing,
    setView,
    setStatus,
    sync,
    pushHistory,
    getSelectionBounds,
    selectElement,
  });

  const commit = (coalesce = false) => {
    syncTextPathHelpers(canvasObj);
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

  useSvgPolylineKeys(drawing, finishPoly, cancelPoly);

  const {
    updateSelectedAttr,
    updateSelectedTransform,
    addLayer,
    removeLayer,
    moveLayer,
    renameLayer,
    toggleLayerFlag,
    selectLayer,
    renameGroup,
    toggleGroupFlag,
    ungroup,
    groupSelected,
    alignSelected,
    distributeSelected,
    applyDef,
    onToggleElementFlag,
    onSelectGroup,
    onTextToPath,
    onCircularText,
    onTextPathChange,
    addTextOnPath,
    exportSvg,
    doExportRaster,
    doExportPdf,
    onImportFile,
    confirmImport,
    onInsertImage,
    onTrace,
    applyNewDocument,
    applyResizeDocument,
    updateText,
    flipH,
    flipV,
    saveEffects,
    saveAnimations,
  } = createEditorActions({
    canvasObj,
    work,
    dialog,
    selected,
    selectedIds,
    docSize,
    svgRef,
    setStatus,
    setDialog,
    setDocSize,
    setView,
    sync,
    pushHistory,
    commit,
  });

  const bounds = buildSelectionBounds(selectionBounds);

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
        onTextChange={updateText}
        onFlipH={flipH}
        onFlipV={flipV}
        onDelete={deleteSelected}
        onGroup={groupSelected}
        onUngroup={() => ungroup()}
        onAlign={alignSelected}
        onDistribute={distributeSelected}

        onGradientSave={(def) => applyDef('gradient', def)}

        onEffectsSave={saveEffects}
        onAnimationsSave={saveAnimations}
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
