import React, { useMemo, useState } from 'react';
import { Modal } from './SvgDialogShared';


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
