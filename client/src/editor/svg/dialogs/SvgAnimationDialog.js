import React, { useState } from 'react';
import { Modal } from './SvgDialogShared';


const ANIM_PRESETS = [
  { value: 'opacity', label: 'Прозрачность', type: 'animate', attributeName: 'opacity', values: '1;0.2;1' },
  { value: 'fill', label: 'Цвет заливки', type: 'animate', attributeName: 'fill', values: '#d4d4d4;#7ec8ff;#d4d4d4' },
  { value: 'stroke', label: 'Цвет обводки', type: 'animate', attributeName: 'stroke', values: '#d4d4d4;#39ff14;#d4d4d4' },
  { value: 'strokeWidth', label: 'Толщина обводки', type: 'animate', attributeName: 'stroke-width', values: '1;4;1' },
  { value: 'x', label: 'Сдвиг по X', type: 'animate', attributeName: 'x', values: '0;20;0', additive: 'sum', types: ['rect', 'text', 'image'] },
  { value: 'y', label: 'Сдвиг по Y', type: 'animate', attributeName: 'y', values: '0;-20;0', additive: 'sum', types: ['rect', 'text', 'image'] },
  { value: 'r', label: 'Радиус', type: 'animate', attributeName: 'r', values: '10;20;10', types: ['circle'] },
  { value: 'rx', label: 'Радиус X', type: 'animate', attributeName: 'rx', values: '5;20;5', types: ['rect', 'ellipse'] },
  { value: 'ry', label: 'Радиус Y', type: 'animate', attributeName: 'ry', values: '5;20;5', types: ['rect', 'ellipse'] },
  { value: 'width', label: 'Ширина', type: 'animate', attributeName: 'width', values: '100;150;100', types: ['rect', 'image'] },
  { value: 'height', label: 'Высота', type: 'animate', attributeName: 'height', values: '100;150;100', types: ['rect', 'image'] },
  { value: 'rotate', label: 'Вращение', type: 'animateTransform', attributeName: 'transform', transformType: 'rotate', values: '0;360', additive: 'sum' },
  { value: 'scale', label: 'Масштаб', type: 'animateTransform', attributeName: 'transform', transformType: 'scale', values: '1 1;1.2 1.2;1 1' },
  { value: 'translate', label: 'Перемещение (transform)', type: 'animateTransform', attributeName: 'transform', transformType: 'translate', values: '0 0;20 -20;0 0', additive: 'sum' },
];

function presetsForType(elementType) {
  return ANIM_PRESETS.filter((preset) => !preset.types || !elementType || preset.types.includes(elementType));
}

function animPresetValue(anim) {
  if (anim.type === 'animateTransform') return anim.transformType || anim.type;
  const name = anim.attributeName || 'opacity';
  return name === 'stroke-width' ? 'strokeWidth' : name;
}

export function AnimationDialog({ animations, elementType, onSave, onClose }) {
  const [draft, setDraft] = useState(() => (animations || []).map((item) => ({
    id: item.id || `anim_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    type: item.type || 'animate',
    attributeName: item.attributeName || 'opacity',
    values: item.values || '',
    dur: item.dur || '2s',
    begin: item.begin || '0s',
    repeatCount: item.repeatCount || 'indefinite',
    calcMode: item.calcMode || 'linear',
    additive: item.additive,
    accumulate: item.accumulate,
    from: item.from,
    to: item.to,
    by: item.by,
    transformType: item.transformType || (item.type === 'animateTransform' ? item.typeAttr : undefined),
  })));

  const update = (index, patch) => setDraft((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));

  const applyPreset = (index, presetValue) => {
    const preset = ANIM_PRESETS.find((p) => p.value === presetValue) || ANIM_PRESETS[0];
    update(index, {
      type: preset.type,
      attributeName: preset.attributeName,
      values: preset.values,
      transformType: preset.transformType,
      additive: preset.additive,
      accumulate: undefined,
    });
  };

  const availablePresets = presetsForType(elementType);

  return (
    <Modal
      title="Анимация (SMIL)"
      onClose={onClose}
      wide
      footer={<button className="btn btn-sm btn-primary" onClick={() => onSave(draft)}>Применить</button>}
    >
      <div className="muted mb-2" style={{ fontSize: 12, lineHeight: 1.35 }}>
        Значения через <code>;</code>, например <code>1;0.2;1</code>.
        {(elementType === 'circle' || elementType === 'ellipse' || elementType === 'line' || elementType === 'path' || elementType === 'polygon' || elementType === 'polyline' || elementType === 'star') && <span> Для этой фигуры вместо X/Y используйте «Перемещение (transform)».</span>}
      </div>
      <button type="button" className="btn btn-sm mb-2" onClick={() => setDraft((prev) => [...prev, {
        id: `anim_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        type: 'animate',
        attributeName: 'opacity',
        values: '1;0.2;1',
        dur: '2s',
        begin: '0s',
        repeatCount: 'indefinite',
        calcMode: 'linear',
        transformType: undefined,
      }])}>+ Добавить анимацию</button>
      {draft.length === 0 && <div className="muted">Анимаций нет</div>}
      {draft.map((animation, index) => {
        const presetValue = animPresetValue(animation);
        return (
          <div className="effect-row" key={animation.id || index}>
            <div className="d-flex justify-content-between align-items-center mb-1">
              <strong>{ANIM_PRESETS.find((p) => p.value === presetValue)?.label || 'Анимация'}</strong>
              <button type="button" className="btn btn-sm" onClick={() => setDraft((prev) => prev.filter((_, i) => i !== index))} title="Удалить">×</button>
            </div>
            <div className="row g-2">
              <div className="col-6">
                <label>Что анимировать</label>
                <select className="form-select" value={presetValue} onChange={(e) => applyPreset(index, e.target.value)}>
                  {(!availablePresets.some((p) => p.value === presetValue) && ANIM_PRESETS.find((p) => p.value === presetValue)) && (
                    <option value={presetValue}>{ANIM_PRESETS.find((p) => p.value === presetValue)?.label || presetValue}</option>
                  )}
                  {availablePresets.map((preset) => <option key={preset.value} value={preset.value}>{preset.label}</option>)}
                </select>
              </div>
              <div className="col-6">
                <label>Значения (через ;)</label>
                <input className="form-control" value={animation.values || ''} onChange={(e) => update(index, { values: e.target.value })} placeholder="например 1;0;1" />
              </div>
              <div className="col-4">
                <label>Длительность</label>
                <input className="form-control" value={animation.dur || '2s'} onChange={(e) => update(index, { dur: e.target.value })} placeholder="2s" />
              </div>
              <div className="col-4">
                <label>Задержка</label>
                <input className="form-control" value={animation.begin || '0s'} onChange={(e) => update(index, { begin: e.target.value })} placeholder="0s" />
              </div>
              <div className="col-4">
                <label>Повторы</label>
                <select className="form-select" value={['indefinite','1','2','3','5','10'].includes(String(animation.repeatCount)) ? String(animation.repeatCount) : '__custom'} onChange={(e) => update(index, { repeatCount: e.target.value === '__custom' ? animation.repeatCount || '1' : e.target.value })}>
                  <option value="indefinite">Бесконечно</option>
                  <option value="1">1 раз</option>
                  <option value="2">2 раза</option>
                  <option value="3">3 раза</option>
                  <option value="5">5 раз</option>
                  <option value="10">10 раз</option>
                  <option value="__custom">Другое…</option>
                </select>
              </div>
              {!['indefinite','1','2','3','5','10'].includes(String(animation.repeatCount)) && (
                <div className="col-4">
                  <label>Повторы (значение)</label>
                  <input className="form-control" value={animation.repeatCount || '1'} onChange={(e) => update(index, { repeatCount: e.target.value })} placeholder="indefinite или 3" />
                </div>
              )}
              <div className="col-4">
                <label>Интерполяция</label>
                <select className="form-select" value={animation.calcMode || 'linear'} onChange={(e) => update(index, { calcMode: e.target.value })}>
                  <option value="linear">Плавно</option>
                  <option value="discrete">Скачками</option>
                  <option value="paced">Равномерно</option>
                  <option value="spline">Сплайн</option>
                </select>
              </div>
              {animation.type === 'animateTransform' && (
                <div className="col-12">
                  <div className="muted" style={{ fontSize: 11 }}>Вращение: <code>0;360</code>. Масштаб: <code>1 1;1.2 1.2;1 1</code>. Перемещение: <code>0 0;20 -20;0 0</code>.</div>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </Modal>
  );
}
