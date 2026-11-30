import React, { useEffect, useRef, useState } from 'react';
import { MASK_SHAPES, MASK_SHAPE_LABELS, validateMaskCrop } from './maskShapes';
import { validateCrop } from './rasterUtils';

const parseNumberInput = (value) => (value === '' ? '' : Number(value));

function Panel({ title, children }) {
  return (
    <div>
      <div className="panel-title">{title}</div>
      {children}
    </div>
  );
}

function Row({ label, children }) {
  return (
    <div className="prop-row">
      <label>{label}</label>
      {children}
    </div>
  );
}

export default function RasterPropertiesPanel({ activeTool, imageInfo, state, actions }) {
  const {
    resizeW, resizeH, resizeScale, interp,
    crop, maskCrop, angle, centerX, centerY,
    brightness, contrast, balance,
    noiseType, noiseAmount, noiseStddev,
    blurType, blurK,
  } = state;

  const {
    setResizeW, setResizeH, setResizeScale, setInterp,
    setCrop, setMaskCrop, setAngle, setCenterX, setCenterY,
    setBrightness, setContrast, setBalance,
    setNoiseType, setNoiseAmount, setNoiseStddev,
    setBlurType, setBlurK,
    applyTool,
  } = actions;

  const [cropError, setCropError] = useState('');
  const [maskError, setMaskError] = useState('');
  // Ввод хранится отдельно: некорректное значение не попадает в состояние холста
  // до тех пор, пока пользователь не нажмёт «Применить».
  const [cropDrafts, setCropDrafts] = useState(() => ({
    x: String(crop?.x ?? ''),
    y: String(crop?.y ?? ''),
    width: String(crop?.width ?? ''),
    height: String(crop?.height ?? ''),
  }));
  const [maskDrafts, setMaskDrafts] = useState(() => ({
    shape: maskCrop?.shape ?? 'star',
    cx: String(maskCrop?.cx ?? ''),
    cy: String(maskCrop?.cy ?? ''),
    size: String(maskCrop?.size ?? ''),
  }));
  // Синхронизируем черновики с холстом, но не перетираем введённое вручную
  // (в том числе некорректное) значение до нажатия «Применить».
  const lastCropSyncRef = useRef(null);
  const lastMaskSyncRef = useRef(null);

  useEffect(() => {
    const next = {
      x: String(crop?.x ?? ''),
      y: String(crop?.y ?? ''),
      width: String(crop?.width ?? ''),
      height: String(crop?.height ?? ''),
    };
    const previous = lastCropSyncRef.current;
    setCropDrafts((current) => {
      if (!previous || previous.activeTool !== activeTool) return next;
      return {
        x: current.x === previous.x ? next.x : current.x,
        y: current.y === previous.y ? next.y : current.y,
        width: current.width === previous.width ? next.width : current.width,
        height: current.height === previous.height ? next.height : current.height,
      };
    });
    lastCropSyncRef.current = { activeTool, ...next };
    setCropError('');
  }, [activeTool, crop?.x, crop?.y, crop?.width, crop?.height]);

  useEffect(() => {
    const next = {
      shape: maskCrop?.shape ?? 'star',
      cx: String(maskCrop?.cx ?? ''),
      cy: String(maskCrop?.cy ?? ''),
      size: String(maskCrop?.size ?? ''),
    };
    const previous = lastMaskSyncRef.current;
    setMaskDrafts((current) => {
      if (!previous || previous.activeTool !== activeTool) return next;
      return {
        shape: current.shape === previous.shape ? next.shape : current.shape,
        cx: current.cx === previous.cx ? next.cx : current.cx,
        cy: current.cy === previous.cy ? next.cy : current.cy,
        size: current.size === previous.size ? next.size : current.size,
      };
    });
    lastMaskSyncRef.current = { activeTool, ...next };
    setMaskError('');
  }, [activeTool, maskCrop?.shape, maskCrop?.cx, maskCrop?.cy, maskCrop?.size]);

  if (activeTool === 'resize') {
    return (
      <Panel title="Размер">
        <Row label="W"><input className="form-control" type="number" value={resizeW} onChange={(e) => setResizeW(e.target.value)} /></Row>
        <Row label="H"><input className="form-control" type="number" value={resizeH} onChange={(e) => setResizeH(e.target.value)} /></Row>
        <Row label="%"><input className="form-control" type="number" step="0.1" value={resizeScale} onChange={(e) => setResizeScale(e.target.value)} /></Row>
        <select className="form-select mb-2" value={interp} onChange={(e) => setInterp(e.target.value)}>
          <option value="auto">Авто</option>
          <option value="nearest">Ближайший сосед</option>
          <option value="bilinear">Билинейная</option>
          <option value="bicubic">Бикубическая</option>
        </select>
        <button className="btn btn-sm w-100 mb-1" onClick={() => applyTool('resize', { width: parseInt(resizeW, 10), height: parseInt(resizeH, 10), interpolation: interp })}>По размеру</button>
        <button className="btn btn-sm w-100" onClick={() => applyTool('resize', { scale: parseFloat(resizeScale), interpolation: interp })}>По масштабу</button>
      </Panel>
    );
  }

  if (activeTool === 'crop') {
    const parseCropDrafts = (drafts) => ({
      x: parseNumberInput(drafts.x),
      y: parseNumberInput(drafts.y),
      width: parseNumberInput(drafts.width),
      height: parseNumberInput(drafts.height),
    });
    const updateCrop = (field, rawValue) => {
      const drafts = { ...cropDrafts, [field]: rawValue };
      setCropDrafts(drafts);
      setCropError('');

      // Проверяем весь набор полей: некорректный черновик не попадёт в холст,
      // но если он станет корректным после правки другого поля — применится сразу.
      const parsed = parseCropDrafts(drafts);
      if (!validateCrop(parsed, imageInfo)) setCrop(parsed);
    };
    const onApplyCrop = () => {
      const parsed = parseCropDrafts(cropDrafts);
      const error = validateCrop(parsed, imageInfo);
      if (error) {
        setCropError(error);
        return;
      }
      setCropError('');
      setCrop(parsed);
      applyTool('crop', parsed);
    };
    const onCropFieldKeyDown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        onApplyCrop();
      }
    };

    return (
      <Panel title="Обрезка">
        <Row label="X"><input className="form-control" type="number" value={cropDrafts.x} onChange={(e) => updateCrop('x', e.target.value)} onKeyDown={onCropFieldKeyDown} /></Row>
        <Row label="Y"><input className="form-control" type="number" value={cropDrafts.y} onChange={(e) => updateCrop('y', e.target.value)} onKeyDown={onCropFieldKeyDown} /></Row>
        <Row label="W"><input className="form-control" type="number" value={cropDrafts.width} onChange={(e) => updateCrop('width', e.target.value)} onKeyDown={onCropFieldKeyDown} /></Row>
        <div className="prop-row mb-2"><label>H</label><input className="form-control" type="number" value={cropDrafts.height} onChange={(e) => updateCrop('height', e.target.value)} onKeyDown={onCropFieldKeyDown} /></div>
        <button className="btn btn-sm w-100" onClick={onApplyCrop}>Применить (Enter)</button>
        {cropError && <div className="text-danger" style={{ fontSize: 12, marginTop: 6 }}>{cropError}</div>}
        <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>Мышь: выделение. Стрелки: сдвиг.</div>
      </Panel>
    );
  }

  if (activeTool === 'maskCrop') {
    const parseMaskDrafts = (drafts) => ({
      shape: drafts.shape,
      cx: parseNumberInput(drafts.cx),
      cy: parseNumberInput(drafts.cy),
      size: parseNumberInput(drafts.size),
    });
    const updateMask = (field, rawValue) => {
      const drafts = { ...maskDrafts, [field]: rawValue };
      setMaskDrafts(drafts);
      setMaskError('');

      const parsed = parseMaskDrafts(drafts);
      if (!validateMaskCrop(parsed, imageInfo)) setMaskCrop(parsed);
    };
    const onApplyMask = () => {
      const parsed = parseMaskDrafts(maskDrafts);
      const error = validateMaskCrop(parsed, imageInfo);
      if (error) {
        setMaskError(error);
        return;
      }
      setMaskError('');
      setMaskCrop(parsed);
      applyTool('maskCrop', parsed);
    };
    const onMaskFieldKeyDown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        onApplyMask();
      }
    };

    return (
      <Panel title="Вырезка по маске">
        <select className="form-select mb-2" value={maskDrafts.shape} onChange={(e) => updateMask('shape', e.target.value)} onKeyDown={onMaskFieldKeyDown}>
          {MASK_SHAPES.map((shape) => (
            <option key={shape} value={shape}>{MASK_SHAPE_LABELS[shape]}</option>
          ))}
        </select>
        <Row label="CX"><input className="form-control" type="number" value={maskDrafts.cx} onChange={(e) => updateMask('cx', e.target.value)} onKeyDown={onMaskFieldKeyDown} /></Row>
        <Row label="CY"><input className="form-control" type="number" value={maskDrafts.cy} onChange={(e) => updateMask('cy', e.target.value)} onKeyDown={onMaskFieldKeyDown} /></Row>
        <div className="prop-row mb-2">
          <label>Размер</label>
          <input className="form-control" type="number" min="3" value={maskDrafts.size} onChange={(e) => updateMask('size', e.target.value)} onKeyDown={onMaskFieldKeyDown} />
        </div>
        <button className="btn btn-sm w-100" onClick={onApplyMask}>Применить (Enter)</button>
        {maskError && <div className="text-danger" style={{ fontSize: 12, marginTop: 6 }}>{maskError}</div>}
        <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>Клик по холсту задаёт центр маски.</div>
      </Panel>
    );
  }

  if (activeTool === 'flipH' || activeTool === 'flipV') {
    return (
      <Panel title="Отражение">
        <div className="d-flex gap-1">
          <button className="btn btn-sm w-100" onClick={() => applyTool('flipH', { mode: 'h' })} title="Горизонтально (H)">H</button>
          <button className="btn btn-sm w-100" onClick={() => applyTool('flipV', { mode: 'v' })} title="Вертикально (V)">V</button>
          <button className="btn btn-sm w-100" onClick={() => applyTool('flipH', { mode: 'b' })} title="Оба">HV</button>
        </div>
      </Panel>
    );
  }

  if (activeTool === 'rotate') {
    return (
      <Panel title="Поворот">
        <Row label="°"><input className="form-control" type="number" step="0.1" value={angle} onChange={(e) => setAngle(e.target.value)} /></Row>
        <Row label="CX"><input className="form-control" type="number" placeholder="центр" value={centerX} onChange={(e) => setCenterX(e.target.value)} /></Row>
        <div className="prop-row mb-2"><label>CY</label><input className="form-control" type="number" placeholder="центр" value={centerY} onChange={(e) => setCenterY(e.target.value)} /></div>
        <button className="btn btn-sm w-100" onClick={() => applyTool('rotate', { angle: Number(angle), center: (centerX !== '' && centerY !== '') ? { x: Number(centerX), y: Number(centerY) } : undefined })}>Применить (Enter)</button>
        <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>Стрелки: ±угол.</div>
      </Panel>
    );
  }

  if (activeTool === 'brightness') {
    return (
      <Panel title="Яркость / контраст">
        <label>Яркость: {brightness}</label>
        <input type="range" min="-100" max="100" value={brightness} onChange={(e) => setBrightness(e.target.value)} />
        <label>Контраст: {contrast}</label>
        <input type="range" min="0" max="3" step="0.05" value={contrast} onChange={(e) => setContrast(e.target.value)} />
        <button className="btn btn-sm w-100" onClick={() => applyTool('brightness', { brightness: Number(brightness), contrast: Number(contrast) })}>Применить (Enter)</button>
      </Panel>
    );
  }

  if (activeTool === 'color') {
    return (
      <Panel title="Цвет">
        <label>R: {balance.r}</label>
        <input type="range" min="0" max="3" step="0.05" value={balance.r} onChange={(e) => setBalance({ ...balance, r: +e.target.value })} />
        <label>G: {balance.g}</label>
        <input type="range" min="0" max="3" step="0.05" value={balance.g} onChange={(e) => setBalance({ ...balance, g: +e.target.value })} />
        <label>B: {balance.b}</label>
        <input type="range" min="0" max="3" step="0.05" value={balance.b} onChange={(e) => setBalance({ ...balance, b: +e.target.value })} />
        <button className="btn btn-sm w-100" onClick={() => applyTool('color', balance)}>Применить</button>
      </Panel>
    );
  }

  if (activeTool === 'noise') {
    return (
      <Panel title="Шум">
        <select className="form-select mb-2" value={noiseType} onChange={(e) => setNoiseType(e.target.value)}>
          <option value="gaussian">Гауссов</option>
          <option value="sp">Соль и перец</option>
        </select>
        {noiseType === 'gaussian' ? (
          <Row label="σ"><input className="form-control" type="number" value={noiseStddev} onChange={(e) => setNoiseStddev(e.target.value)} /></Row>
        ) : (
          <Row label="%"><input className="form-control" type="number" step="0.01" value={noiseAmount} onChange={(e) => setNoiseAmount(e.target.value)} /></Row>
        )}
        <button className="btn btn-sm w-100 mt-2" onClick={() => applyTool('noise', { type: noiseType, stddev: Number(noiseStddev), amount: Number(noiseAmount) })}>Применить</button>
      </Panel>
    );
  }

  if (activeTool === 'blur') {
    return (
      <Panel title="Размытие">
        <select className="form-select mb-2" value={blurType} onChange={(e) => setBlurType(e.target.value)}>
          <option value="gaussian">Гауссово</option>
          <option value="mean">Среднее</option>
          <option value="median">Медианное</option>
        </select>
        <Row label="K"><input className="form-control" type="number" min="1" step="2" value={blurK} onChange={(e) => setBlurK(e.target.value)} /></Row>
        <button className="btn btn-sm w-100 mt-2" onClick={() => applyTool('blur', { type: blurType, ksize: parseInt(blurK, 10) })}>Применить</button>
      </Panel>
    );
  }

  return <div className="muted" style={{ fontSize: 13 }}>Выберите инструмент</div>;
}
