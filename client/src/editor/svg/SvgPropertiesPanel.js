import React, { useState } from 'react';
import { AnimationDialog, EffectsDialog, GradientDialog } from './dialogs/SvgDialogs';
import { getFontOptions } from './svgText';
import { cssColorToHex, EFFECT_TYPES, starPoints } from './svgUtils';

function PropRow({ label, children }) {
  return (
    <div className="prop-row">
      <label>{label}</label>
      {children}
    </div>
  );
}

const DASH_PRESETS = [
  { value: '', label: 'Сплошная' },
  { value: '4 3', label: 'Пунктир' },
  { value: '10 5', label: 'Длинный пунктир' },
  { value: '2 3', label: 'Точки' },
  { value: '12 4 2 4', label: 'Штрих-точка' },
];

export default function SvgPropertiesPanel({
  selected,
  selectedElements = [],
  canvas,
  onAttrChange,
  onTransformChange,
  onTextChange,
  onFlipH,
  onFlipV,
  onDelete,
  onGroup,
  onUngroup,
  onAlign,
  onDistribute,

  onGradientSave,
  onEffectsSave,
  onAnimationsSave,
  onTextToPath,
  onCircularText,
  onTextPathChange,
  onAddTextOnPath,
}) {
  const [dialog, setDialog] = useState(null);
  const [lockAspect, setLockAspect] = useState(false);
  const [circleRadius, setCircleRadius] = useState(100);

  if (!selected) {
    return (
      <div className="properties-panel">
        <div className="panel-title">Свойства</div>
        <div className="muted" style={{ fontSize: 13 }}>
          Выберите объект на холсте. Удерживайте Shift для выделения нескольких объектов.
        </div>
      </div>
    );
  }

  const attrs = selected.attrs || {};
  const transform = selected.transform || {};
  const gradients = canvas?.defs?.gradients || [];
  const curveTypes = new Set(['path', 'line', 'polyline', 'polygon', 'rect', 'ellipse', 'circle', 'star']);
  const curves = (canvas?.elements || []).filter((element) => curveTypes.has(element.type) && !element.helper && element.id !== selected?.id);
  const rawTextPathHref = selected?.textPath?.href || '';
  const textPathTarget = rawTextPathHref.startsWith('#') ? canvas?.getElement?.(rawTextPathHref.slice(1)) : null;
  const displayTextPathHref = (textPathTarget?.helper && textPathTarget.helperTarget)
    ? `#${textPathTarget.helperTarget}`
    : rawTextPathHref;
  const selectedGradient = gradients.find((gradient) => attrs.fill === `url(#${gradient.id})`);

  const setScale = (key, rawValue) => {
    const value = Number(rawValue) || 0;
    if (!lockAspect) {
      onTransformChange(key, value);
      return;
    }
    if (key === 'scaleX') {
      const ratio = transform.scaleX ? value / transform.scaleX : 1;
      onTransformChange({ scaleX: value, scaleY: (transform.scaleY || 1) * ratio });
    } else {
      const ratio = transform.scaleY ? value / transform.scaleY : 1;
      onTransformChange({ scaleY: value, scaleX: (transform.scaleX || 1) * ratio });
    }
  };

  const updateStar = (key, value) => {
    const spikes = key === 'spikes' ? Number(value) : Number(attrs.spikes) || 5;
    const outerR = key === 'outerR' ? Number(value) : Number(attrs.outerR) || 40;
    const innerRatio = key === 'innerRatio' ? Number(value) : Number(attrs.innerRatio) || 0.5;
    const cx = Number(attrs.cx ?? transform.originX ?? 0);
    const cy = Number(attrs.cy ?? transform.originY ?? 0);
    onAttrChange({
      spikes,
      outerR,
      innerRatio,
      points: starPoints(cx, cy, Math.max(3, spikes), Math.max(1, outerR), Math.max(1, outerR * Math.max(0.05, innerRatio))),
    });
  };

  const selectedCount = selectedElements.length || 1;

  return (
    <div className="properties-panel">
      <div className="panel-title">Свойства</div>
      <div className="muted mb-2" style={{ fontSize: 12 }}>
        {selectedCount > 1 ? `Выделено объектов: ${selectedCount}` : selected.name || selected.type}
      </div>

      <div className="panel-title">Заливка и обводка</div>
      <PropRow label="Заливка">
        <div className="d-flex gap-1">
          <input type="color" className="form-control form-control-color" value={cssColorToHex(attrs.fill, '#808080')} onChange={(e) => onAttrChange('fill', e.target.value)} title="Цвет заливки" />
          <input className="form-control" value={attrs.fill || ''} onChange={(e) => onAttrChange('fill', e.target.value)} />
        </div>
      </PropRow>
      <PropRow label="Обводка">
        <div className="d-flex gap-1">
          <input type="color" className="form-control form-control-color" value={cssColorToHex(attrs.stroke, '#d4d4d4')} onChange={(e) => onAttrChange('stroke', e.target.value)} title="Цвет обводки" />
          <input className="form-control" value={attrs.stroke || ''} onChange={(e) => onAttrChange('stroke', e.target.value)} />
        </div>
      </PropRow>
      <PropRow label="Толщина">
        <input className="form-control" type="number" min="0" step="0.5" value={attrs.strokeWidth ?? 1} onChange={(e) => onAttrChange('strokeWidth', Number(e.target.value))} />
      </PropRow>
      <PropRow label="Пунктир">
        <select className="form-select" value={DASH_PRESETS.some((preset) => preset.value === attrs.strokeDasharray) ? attrs.strokeDasharray : ''} onChange={(e) => onAttrChange('strokeDasharray', e.target.value)}>
          {DASH_PRESETS.map((preset) => <option key={preset.value} value={preset.value}>{preset.label}</option>)}
          {attrs.strokeDasharray && !DASH_PRESETS.some((preset) => preset.value === attrs.strokeDasharray) && <option value={attrs.strokeDasharray}>{attrs.strokeDasharray}</option>}
        </select>
      </PropRow>

      <PropRow label="Прозрачность">
        <input className="form-control" type="number" min="0" max="1" step="0.05" value={attrs.opacity ?? 1} onChange={(e) => onAttrChange('opacity', Number(e.target.value))} />
      </PropRow>

      {selected.type === 'rect' && (
        <PropRow label="Скругление">
          <input className="form-control" type="number" min="0" value={attrs.rx || 0} onChange={(e) => { const value = Number(e.target.value); onAttrChange({ rx: value, ry: value }); }} />
        </PropRow>
      )}
      {selected.type === 'star' && (
        <div className="row g-1 mb-2">
          <div className="col"><label>Лучи</label><input className="form-control" type="number" min="3" value={attrs.spikes || 5} onChange={(e) => updateStar('spikes', e.target.value)} /></div>
          <div className="col"><label>Радиус</label><input className="form-control" type="number" min="1" value={attrs.outerR || 40} onChange={(e) => updateStar('outerR', e.target.value)} /></div>
          <div className="col"><label>Внутр.</label><input className="form-control" type="number" step="0.05" min="0.05" max="0.95" value={attrs.innerRatio || 0.5} onChange={(e) => updateStar('innerRatio', e.target.value)} /></div>
        </div>
      )}

      <div className="panel-title">Градиенты</div>
      <PropRow label="Градиент">
        <select className="form-select" value={selectedGradient?.id || ''} onChange={(e) => {
          const gradient = gradients.find((item) => item.id === e.target.value);
          if (gradient) onAttrChange('fill', `url(#${gradient.id})`);
        }}>
          <option value="">Не применён</option>
          {gradients.map((gradient) => <option key={gradient.id} value={gradient.id}>{gradient.type === 'radial' ? 'Радиальный' : 'Линейный'} {gradient.id.slice(-4)}</option>)}
        </select>
      </PropRow>
      <div className="d-flex gap-1 mb-2">
        <button className="btn btn-sm w-100" onClick={() => setDialog({ type: 'gradient' })}>Создать градиент</button>
        {selectedGradient && <button className="btn btn-sm w-100" onClick={() => setDialog({ type: 'gradient', def: selectedGradient })}>Изменить градиент</button>}
      </div>

      {selected.type === 'text' && (
        <>
          <div className="panel-title">Текст</div>
          <label>Содержимое</label>
          <textarea className="form-control mb-1" rows={2} value={selected.text || ''} onChange={(e) => onTextChange(e.target.value)} />
          <PropRow label="Шрифт">
            <select className="form-select" value={attrs.fontFamily || 'Roboto'} onChange={(e) => onAttrChange('fontFamily', e.target.value)}>
              {getFontOptions().map((font) => <option key={font.value} value={font.value}>{font.label}</option>)}
              {attrs.fontFamily && !getFontOptions().some((font) => font.value === attrs.fontFamily) && <option value={attrs.fontFamily}>{attrs.fontFamily}</option>}
            </select>
          </PropRow>
          <div className="row g-1 mb-2">
            <div className="col"><label>Размер</label><input className="form-control" type="number" min="1" value={attrs.fontSize || 24} onChange={(e) => onAttrChange('fontSize', Number(e.target.value))} /></div>
            <div className="col"><label>Межбукв.</label><input className="form-control" type="number" step="0.5" value={attrs.letterSpacing || 0} onChange={(e) => onAttrChange('letterSpacing', Number(e.target.value))} /></div>
          </div>
          <PropRow label="Выравнивание">
            <select className="form-select" value={attrs.textAlign || 'start'} onChange={(e) => onAttrChange('textAlign', e.target.value)}>
              <option value="start">По левому краю</option>
              <option value="middle">По центру</option>
              <option value="end">По правому краю</option>
            </select>
          </PropRow>
          <PropRow label="Текст по пути">
            <select className="form-select" value={displayTextPathHref} onChange={(e) => onTextPathChange(e.target.value)}>
              <option value="">Обычный текст</option>
              {curves.map((curve) => <option key={curve.id} value={`#${curve.id}`}>{curve.name || curve.type || 'Кривая'}</option>)}
            </select>
          </PropRow>
          {selected.textPath?.href && (
            <PropRow label="Сдвиг (%)">
              <input
                type="number"
                step="1"
                className="form-control"
                value={parseFloat(String(selected.textPath.startOffset ?? '0').replace('%', '')) || 0}
                onChange={(e) => onTextPathChange(selected.textPath.href, e.target.value === '' ? '0%' : `${e.target.value}%`)}
              />
            </PropRow>
          )}
          <PropRow label="Радиус окружности">
            <input
              type="number"
              min="20"
              step="1"
              className="form-control"
              value={circleRadius}
              onChange={(e) => setCircleRadius(Number(e.target.value) || 20)}
            />
          </PropRow>
          <div className="d-flex gap-1 mb-2">
            <button className="btn btn-sm w-100" onClick={() => onCircularText(circleRadius)}>По окружности</button>
            <button className="btn btn-sm w-100" onClick={onTextToPath}>В контуры</button>
          </div>
          <div className="muted mb-2" style={{ fontSize: 11, lineHeight: 1.35 }}>
            По пути: выберите кривую. По окружности: применяет круговой текст с заданным радиусом. В контуры: в path.
          </div>
        </>
      )}

      {selected.type !== 'text' && curveTypes.has(selected.type) && (
        <>
          <div className="panel-title">Текст по контуру</div>
          <div className="d-flex gap-1 mb-2">
            <button className="btn btn-sm w-100" onClick={() => onAddTextOnPath?.(selected)}>
              Добавить текст по пути
            </button>
          </div>
          <div className="muted mb-2" style={{ fontSize: 11, lineHeight: 1.35 }}>
            Создаст текстовый элемент, привязанный к этой фигуре.
          </div>
        </>
      )}

      <div className="panel-title">Эффекты и анимация</div>
      <div className="d-flex gap-1 mb-2">
        <button className="btn btn-sm w-100" onClick={() => setDialog({ type: 'effects' })}>
          Эффекты {selected.effects?.length ? `(${selected.effects.length})` : ''}
        </button>
        <button className="btn btn-sm w-100" onClick={() => setDialog({ type: 'animations' })}>
          Анимация {selected.animations?.length ? `(${selected.animations.length})` : ''}
        </button>
      </div>
      <div className="muted mb-2" style={{ fontSize: 11 }}>
        {EFFECT_TYPES.filter((effect) => selected.effects?.some((item) => item.type === effect.value)).map((effect) => effect.label).join(', ') || 'Эффекты не применены'}
      </div>

      <div className="panel-title">Трансформация</div>
      <div className="row g-1">
        {['x', 'y', 'rotate', 'skewX', 'skewY'].map((key) => (
          <div className="col-6" key={key}>
            <label>{({ x: 'X', y: 'Y', rotate: 'Поворот', skewX: 'Наклон X', skewY: 'Наклон Y' })[key]}</label>
            <input className="form-control" type="number" step={key === 'rotate' || key.startsWith('skew') ? 1 : 0.5} value={transform[key] || 0} onChange={(e) => onTransformChange(key, Number(e.target.value))} />
          </div>
        ))}
        <div className="col-6">
          <label>Масштаб X</label>
          <input className="form-control" type="number" step="0.1" value={transform.scaleX ?? 1} onChange={(e) => setScale('scaleX', e.target.value)} />
        </div>
        <div className="col-6">
          <label>Масштаб Y</label>
          <input className="form-control" type="number" step="0.1" value={transform.scaleY ?? 1} onChange={(e) => setScale('scaleY', e.target.value)} />
        </div>
      </div>
      <label className="d-flex align-items-center gap-2 mt-2 mb-2">
        <input type="checkbox" checked={lockAspect} onChange={(e) => setLockAspect(e.target.checked)} />
        Сохранять пропорции
      </label>
      <div className="d-flex gap-1 mb-2">
        <button className="btn btn-sm w-100" onClick={onFlipH} title="Отражение по горизонтали">↔</button>
        <button className="btn btn-sm w-100" onClick={onFlipV} title="Отражение по вертикали">↕</button>
      </div>

      <div className="panel-title">Группы и выравнивание</div>
      <div className="d-flex gap-1 mb-1">
        <button className="btn btn-sm w-100" disabled={selectedElements.length < 2} onClick={onGroup}>Сгруппировать</button>
        <button className="btn btn-sm w-100" onClick={onUngroup}>Разгруппировать</button>
      </div>
      <div className="align-grid mb-2">
        {[
          ['left', '⬅', 'По левому краю'],
          ['hcenter', '↔', 'По центру по горизонтали'],
          ['right', '➡', 'По правому краю'],
          ['top', '⬆', 'По верхнему краю'],
          ['vcenter', '↕', 'По центру по вертикали'],
          ['bottom', '⬇', 'По нижнему краю'],
          ['hdist', '⇔', 'Распределить по горизонтали'],
          ['vdist', '⇕', 'Распределить по вертикали'],
        ].map(([mode, icon, title]) => (
          <button key={mode} className="btn btn-sm" disabled={selectedElements.length < 2} title={title} onClick={() => (mode.endsWith('dist') ? onDistribute(mode) : onAlign(mode))}>{icon}</button>
        ))}
      </div>
      <button className="btn btn-sm w-100" style={{ background: 'var(--danger)' }} onClick={onDelete} title="Удалить (Del)">Удалить</button>

      {dialog?.type === 'gradient' && (
        <GradientDialog
          gradient={dialog.def}
          onSave={(def) => { onGradientSave(def); setDialog(null); }}
          onClose={() => setDialog(null)}
        />
      )}

      {dialog?.type === 'effects' && (
        <EffectsDialog
          effects={selected.effects}
          onSave={(effects) => { onEffectsSave(effects); setDialog(null); }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.type === 'animations' && (
        <AnimationDialog
          animations={selected.animations}
          elementType={selected.type}
          onSave={(animations) => { onAnimationsSave(animations); setDialog(null); }}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}
