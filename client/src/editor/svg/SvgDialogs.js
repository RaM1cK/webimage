import React, { useMemo, useState } from 'react';
import { cssColorToHex, EFFECT_TYPES } from './svgUtils';

function Modal({ title, children, onClose, footer, wide }) {
  return (
    <div className="svg-modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div className={`svg-modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="svg-modal-header">
          <strong>{title}</strong>
          <button type="button" className="icon-btn" onClick={onClose} title="Закрыть">×</button>
        </div>
        <div className="svg-modal-body">{children}</div>
        {footer && <div className="svg-modal-footer">{footer}</div>}
      </div>
    </div>
  );
}

export function NewDocumentDialog({ initial, onSubmit, onClose, title = 'Новый векторный холст', submitLabel = 'Создать' }) {
  const [width, setWidth] = useState(initial?.width ?? 800);
  const [height, setHeight] = useState(initial?.height ?? 600);
  const [unit, setUnit] = useState(initial?.unit ?? 'px');

  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={<button className="btn btn-sm btn-primary" onClick={() => onSubmit({ width: Math.max(1, Number(width) || 800), height: Math.max(1, Number(height) || 600), unit })}>{submitLabel}</button>}
    >
      <div className="row g-2">
        <div className="col">
          <label>Ширина</label>
          <input className="form-control" type="number" min="1" value={width} onChange={(e) => setWidth(e.target.value)} />
        </div>
        <div className="col">
          <label>Высота</label>
          <input className="form-control" type="number" min="1" value={height} onChange={(e) => setHeight(e.target.value)} />
        </div>
        <div className="col">
          <label>Единицы</label>
          <select className="form-select" value={unit} onChange={(e) => setUnit(e.target.value)}>
            <option value="px">пиксели</option>
            <option value="mm">миллиметры</option>
          </select>
        </div>
      </div>
    </Modal>
  );
}

function svgDataUrl(markup) {
  return `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(markup || '<svg xmlns="http://www.w3.org/2000/svg"></svg>')))}`;
}

export function ImportPreviewDialog({ fileName, previewMarkup, warnings, onConfirm, onClose }) {
  return (
    <Modal
      title="Предпросмотр импорта"
      onClose={onClose}
      wide
      footer={<button className="btn btn-sm btn-primary" onClick={onConfirm}>Импортировать</button>}
    >
      <div className="muted mb-2">{fileName}</div>
      <div className="svg-import-preview">
        <img src={svgDataUrl(previewMarkup)} alt="Предпросмотр SVG" />
      </div>
      {warnings?.length > 0 && (
        <div className="svg-warnings">
          <div className="panel-title mb-1">Предупреждения</div>
          <ul>{warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>
        </div>
      )}
    </Modal>
  );
}

function colorInputValue(color) {
  return cssColorToHex(color, '#ffffff');
}

export function GradientDialog({ gradient, onSave, onClose }) {
  const [draft, setDraft] = useState(() => ({
    ...(gradient || {}),
    id: gradient?.id,
    type: gradient?.type || gradient?.attrs?.type || 'linear',
    x1: gradient?.x1 ?? gradient?.attrs?.x1 ?? 0,
    y1: gradient?.y1 ?? gradient?.attrs?.y1 ?? 0,
    x2: gradient?.x2 ?? gradient?.attrs?.x2 ?? 1,
    y2: gradient?.y2 ?? gradient?.attrs?.y2 ?? 0,
    cx: gradient?.cx ?? gradient?.attrs?.cx ?? 0.5,
    cy: gradient?.cy ?? gradient?.attrs?.cy ?? 0.5,
    r: gradient?.r ?? gradient?.attrs?.r ?? 0.5,
    stops: (gradient?.stops?.length ? gradient.stops : [
      { offset: '0%', color: '#ffffff', opacity: 1 },
      { offset: '100%', color: '#3f3f46', opacity: 1 },
    ]).map((stop) => ({ ...stop, color: stop.color || stop.stopColor || '#ffffff', opacity: stop.opacity ?? stop.stopOpacity ?? 1 })),
  }));

  const updateStop = (index, patch) => {
    setDraft((prev) => ({
      ...prev,
      stops: prev.stops.map((stop, i) => (i === index ? { ...stop, ...patch } : stop)),
    }));
  };

  return (
    <Modal
      title={gradient ? 'Редактировать градиент' : 'Новый градиент'}
      onClose={onClose}
      footer={<button className="btn btn-sm btn-primary" onClick={() => onSave(draft)}>Применить</button>}
    >
      <label>Тип</label>
      <select className="form-select mb-2" value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value })}>
        <option value="linear">Линейный</option>
        <option value="radial">Радиальный</option>
      </select>
      {draft.type === 'linear' ? (
        <>
          <div className="muted mb-1" style={{ fontSize: 11 }}>Координаты: 0 — начало, 1 — конец.</div>
          <div className="row g-2 mb-2">
            {[['x1','Начало X'],['y1','Начало Y'],['x2','Конец X'],['y2','Конец Y']].map(([key, label]) => (
              <div className="col-6" key={key}>
                <label>{label}</label>
                <input className="form-control" type="number" step="0.1" value={draft[key]} onChange={(e) => setDraft({ ...draft, [key]: Number(e.target.value) })} />
              </div>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="muted mb-1" style={{ fontSize: 11 }}>Значения от 0 до 1.</div>
          <div className="row g-2 mb-2">
            {[['cx','Центр X'],['cy','Центр Y'],['r','Радиус']].map(([key, label]) => (
              <div className="col" key={key}>
                <label>{label}</label>
                <input className="form-control" type="number" step="0.1" value={draft[key]} onChange={(e) => setDraft({ ...draft, [key]: Number(e.target.value) })} />
              </div>
            ))}
          </div>
        </>
      )}
      <div className="panel-title">Цветовые точки</div>
      <div className="d-flex gap-1 mb-1 muted" style={{ fontSize: 11 }}>
        <span style={{ width: 80 }}>Позиция</span><span style={{ width: 44 }}>Цвет</span><span style={{ width: 70 }}>Прозрачн.</span>
      </div>
      {draft.stops.map((stop, index) => (
        <div className="d-flex align-items-center gap-1 mb-1" key={index}>
          <input className="form-control" style={{ width: 80 }} value={stop.offset} onChange={(e) => updateStop(index, { offset: e.target.value })} title="Позиция, например 0% или 100%" />
          <input type="color" value={colorInputValue(stop.color || stop.stopColor)} onChange={(e) => updateStop(index, { color: e.target.value, stopColor: e.target.value })} title="Цвет" />
          <input className="form-control" type="number" step="0.1" min="0" max="1" style={{ width: 70 }} value={stop.opacity ?? 1} onChange={(e) => updateStop(index, { opacity: Number(e.target.value) })} title="Прозрачность 0–1" />
          <button className="btn btn-sm" type="button" disabled={draft.stops.length <= 2} onClick={() => setDraft((prev) => ({ ...prev, stops: prev.stops.filter((_, i) => i !== index) }))} title="Удалить">−</button>
        </div>
      ))}
      <button className="btn btn-sm" type="button" onClick={() => setDraft((prev) => ({ ...prev, stops: [...prev.stops, { offset: '100%', color: '#808080', opacity: 1 }] }))}>+ Остановка</button>
    </Modal>
  );
}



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

export function TraceDialog({ onTrace, onClose }) {
  const [file, setFile] = useState(null);
  const [threshold, setThreshold] = useState(128);
  const [auto, setAuto] = useState(true);
  const [minArea, setMinArea] = useState(20);
  const [epsilon, setEpsilon] = useState(0.01);
  const [busy, setBusy] = useState(false);
  const previewUrl = useMemo(() => (file ? URL.createObjectURL(file) : ''), [file]);

  const run = async () => {
    if (!file) return;
    setBusy(true);
    try {
      await onTrace(file, { threshold: Number(threshold), auto, minArea: Number(minArea), epsilon: Number(epsilon) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Трассировка растра"
      onClose={onClose}
      footer={<button className="btn btn-sm btn-primary" disabled={!file || busy} onClick={run}>{busy ? 'Трассируем…' : 'Трассировать'}</button>}
    >
      <input className="form-control mb-2" type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] || null)} />
      {previewUrl && <div className="svg-import-preview mb-2"><img src={previewUrl} alt="Исходное изображение" /></div>}
      <label className="d-flex align-items-center gap-2 mb-2"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />Автоматический порог (Отсу)</label>
      <label>Порог</label>
      <input type="range" min="0" max="255" value={threshold} disabled={auto} onChange={(e) => setThreshold(e.target.value)} />
      <div className="row g-2">
        <div className="col">
          <label>Мин. площадь</label>
          <input className="form-control" type="number" min="0" value={minArea} onChange={(e) => setMinArea(e.target.value)} />
        </div>
        <div className="col">
          <label>Упрощение</label>
          <input className="form-control" type="number" step="0.001" min="0" value={epsilon} onChange={(e) => setEpsilon(e.target.value)} />
        </div>
      </div>
    </Modal>
  );
}
