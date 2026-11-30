import React, { useState } from 'react';
import { Modal } from './SvgDialogShared';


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
