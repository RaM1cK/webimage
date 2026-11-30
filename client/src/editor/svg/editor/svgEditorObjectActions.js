import { getSvgPoint } from '../svgUtils';
import { getElementCenterForAlign, setElementCenter } from './svgEditorHelpers';

export function createObjectActions(ctx) {
  const { canvasObj, selected, selectedIds, svgRef, setStatus, sync, commit } = ctx;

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

  return { updateSelectedAttr, updateSelectedTransform, addLayer, removeLayer, moveLayer, renameLayer, toggleLayerFlag, selectLayer, renameGroup, toggleGroupFlag, ungroup, groupSelected, alignSelected, distributeSelected, applyDef, onToggleElementFlag, onSelectGroup };
}
