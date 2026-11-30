import React, { useState } from 'react';
import { EFFECT_TYPES } from '../svgUtils';
import { Modal, colorInputValue } from './SvgDialogShared';


const DEFAULT_EFFECT_PARAMS = {
  blur: { stdDeviation: 3 },
  shadow: { dx: 4, dy: 4, stdDeviation: 3, color: '#000000', opacity: 0.5 },
  innerGlow: { radius: 4, color: '#ffe27a', opacity: 0.9 },
  outerGlow: { radius: 5, color: '#7ec8ff', opacity: 0.9 },
  emboss: {},
  invert: {},
  neon: { radius: 2, color: '#39ff14' },
  chrome: {},
  smoke: { frequency: 0.02, scale: 12 },
};

const EFFECT_PARAM_LABELS = {
  stdDeviation: 'Размытие',
  dx: 'Сдвиг X',
  dy: 'Сдвиг Y',
  color: 'Цвет',
  opacity: 'Прозрачность',
  radius: 'Радиус',
  frequency: 'Частота шума',
  scale: 'Масштаб искажения',
};

export function EffectsDialog({ effects, onSave, onClose }) {
  const [draft, setDraft] = useState(() => (effects || []).map((effect) => ({ ...effect, params: { ...effect.params } })));

  const toggleEffect = (type) => {
    setDraft((prev) => {
      if (prev.some((effect) => effect.type === type)) return prev.filter((effect) => effect.type !== type);
      return [...prev, { type, params: { ...DEFAULT_EFFECT_PARAMS[type] } }];
    });
  };

  const updateParam = (index, key, value) => {
    setDraft((prev) => prev.map((effect, i) => (i === index ? { ...effect, params: { ...effect.params, [key]: value } } : effect)));
  };

  const move = (index, direction) => {
    setDraft((prev) => {
      const next = [...prev];
      const target = index + direction;
      if (target < 0 || target >= next.length) return next;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  return (
    <Modal
      title="Фильтры и эффекты"
      onClose={onClose}
      footer={<button className="btn btn-sm btn-primary" onClick={() => onSave(draft)}>Применить</button>}
    >
      <div className="effect-grid mb-2">
        {EFFECT_TYPES.map((effect) => (
          <label key={effect.value} className="effect-toggle">
            <input type="checkbox" checked={draft.some((item) => item.type === effect.value)} onChange={() => toggleEffect(effect.value)} />
            {effect.label}
          </label>
        ))}
      </div>
      <div className="panel-title">Цепочка</div>
      {draft.length === 0 && <div className="muted">Эффекты не выбраны</div>}
      {draft.map((effect, index) => (
        <div className="effect-row" key={`${effect.type}-${index}`}>
          <div className="d-flex justify-content-between align-items-center mb-1">
            <strong>{EFFECT_TYPES.find((item) => item.value === effect.type)?.label || effect.type}</strong>
            <div className="d-flex gap-1">
              <button type="button" className="btn btn-sm" onClick={() => move(index, -1)} title="Выше">↑</button>
              <button type="button" className="btn btn-sm" onClick={() => move(index, 1)} title="Ниже">↓</button>
              <button type="button" className="btn btn-sm" onClick={() => setDraft((prev) => prev.filter((_, i) => i !== index))} title="Удалить">×</button>
            </div>
          </div>
          {Object.entries(effect.params || {}).map(([key, value]) => (
            <label key={key} className="d-flex align-items-center gap-2 mb-1">
              <span style={{ width: 130, fontSize: 12 }}>{EFFECT_PARAM_LABELS[key] || key}</span>
              {typeof value === 'number' ? (
                <input className="form-control" type="number" step={key === 'opacity' ? 0.1 : key === 'frequency' ? 0.001 : 1} value={value} onChange={(e) => updateParam(index, key, Number(e.target.value))} />
              ) : (
                <input className="form-control" type="color" value={colorInputValue(value)} onChange={(e) => updateParam(index, key, e.target.value)} />
              )}
            </label>
          ))}
        </div>
      ))}
    </Modal>
  );
}
