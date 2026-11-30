import React, { useState } from 'react';
import { Modal, colorInputValue } from './SvgDialogShared';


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
