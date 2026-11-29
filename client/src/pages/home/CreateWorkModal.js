import React from 'react';

export default function CreateWorkModal({
  title,
  workType,
  width,
  height,
  unit,
  onTitleChange,
  onTypeChange,
  onWidthChange,
  onHeightChange,
  onUnitChange,
  onSubmit,
  onCancel,
}) {
  return (
    <div className="card p-3 mb-3" style={{ maxWidth: 420 }}>
      <h5>Новая работа</h5>
      <form onSubmit={onSubmit}>
        <div className="mb-2">
          <label>Название</label>
          <input className="form-control" value={title} onChange={(e) => onTitleChange(e.target.value)} />
        </div>
        <div className="mb-3">
          <label>Тип</label>
          <select className="form-select" value={workType} onChange={(e) => onTypeChange(e.target.value)}>
            <option value="raster">Растровое изображение</option>
            <option value="svg">Векторная графика (SVG)</option>
            <option value="3d">3D-графика</option>
          </select>
        </div>
        {workType === 'svg' && (
          <div className="row g-2 mb-3">
            <div className="col">
              <label>Ширина</label>
              <input className="form-control" type="number" min="1" value={width} onChange={(e) => onWidthChange(e.target.value)} />
            </div>
            <div className="col">
              <label>Высота</label>
              <input className="form-control" type="number" min="1" value={height} onChange={(e) => onHeightChange(e.target.value)} />
            </div>
            <div className="col">
              <label>Единицы</label>
              <select className="form-select" value={unit} onChange={(e) => onUnitChange(e.target.value)}>
                <option value="px">пиксели</option>
                <option value="mm">мм</option>
              </select>
            </div>
          </div>
        )}
        <div className="d-flex gap-2">
          <button className="btn btn-primary" type="submit">Создать</button>
          <button className="btn" type="button" onClick={onCancel}>Отмена</button>
        </div>
      </form>
    </div>
  );
}
