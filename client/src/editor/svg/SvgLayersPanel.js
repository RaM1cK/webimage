import React from 'react';

const TYPE_LABELS = {
  rect: 'Прямоугольник',
  ellipse: 'Эллипс',
  line: 'Линия',
  polyline: 'Ломаная',
  polygon: 'Многоугольник',
  star: 'Звезда',
  text: 'Текст',
  path: 'Контур',
  image: 'Изображение',
  group: 'Группа',
};

export default function SvgLayersPanel({
  layers,
  groups,
  elements = [],
  selectedIds = [],
  activeLayerId,
  collapsed,
  onToggleCollapsed,
  onAddLayer,
  onRemoveLayer,
  onMoveLayer,
  onRenameLayer,
  onToggleLayerFlag,
  onSelectLayer,
  onSelectElement,
  onToggleElementFlag,
  onRenameGroup,
  onToggleGroupFlag,
  onUngroup,
  onSelectGroup,
}) {
  const renderElementRow = (el, nested = false) => (
    <div
      key={el.id}
      className={`svg-layer-row svg-element-row ${nested ? 'nested' : ''} ${selectedIds.includes(el.id) ? 'active' : ''}`}
      onClick={(e) => { e.stopPropagation(); onSelectElement?.(el.id, e.shiftKey || e.ctrlKey || e.metaKey); }}
      title={el.name || TYPE_LABELS[el.type] || el.type}
    >
      <input
        type="checkbox"
        checked={el.visible !== false}
        onChange={() => onToggleElementFlag?.(el.id, 'visible')}
        title="Видимость объекта"
        onClick={(e) => e.stopPropagation()}
      />
      <input
        type="checkbox"
        checked={!!el.locked}
        onChange={() => onToggleElementFlag?.(el.id, 'locked')}
        title="Блокировка объекта"
        onClick={(e) => e.stopPropagation()}
      />
      <span className="svg-element-name">{el.name || TYPE_LABELS[el.type] || el.type}</span>
    </div>
  );

  return (
    <div className={`layers-panel ${collapsed ? 'collapsed' : ''}`}>
      <div className="d-flex justify-content-between align-items-center mb-1">
        <div className="panel-title m-0" style={{ borderBottom: 'none', paddingBottom: 0, marginBottom: 0 }}>
          Слои и объекты
        </div>
        <div className="d-flex gap-1">
          {!collapsed && (
            <>
              <button className="btn btn-sm" onClick={onAddLayer} title="Добавить слой">+</button>
              <button className="btn btn-sm" onClick={() => activeLayerId && onRemoveLayer(activeLayerId)} title="Удалить активный слой" disabled={layers.length <= 1}>−</button>
              <button className="btn btn-sm" onClick={() => onMoveLayer(activeLayerId, 1)} title="Поднять слой" disabled={layers[layers.length - 1]?.id === activeLayerId}>↑</button>
              <button className="btn btn-sm" onClick={() => onMoveLayer(activeLayerId, -1)} title="Опустить слой" disabled={layers[0]?.id === activeLayerId}>↓</button>
            </>
          )}
          <button className="btn btn-sm" onClick={onToggleCollapsed}>{collapsed ? '▸' : '▾'}</button>
        </div>
      </div>

      {!collapsed && (
        <div className="svg-layers-list">
          {[...layers].reverse().map((layer) => {
            const layerElements = elements.filter((el) => el.layer === layer.id && !el.helper);
            const layerGroups = groups.filter((g) => g.layer === layer.id);
            const looseElements = layerElements.filter((el) => !el.groupId);

            return (
              <div key={layer.id} className="svg-layer-group">
                <div
                  className={`svg-layer-row ${layer.id === activeLayerId ? 'active' : ''}`}
                  onClick={() => onSelectLayer(layer.id)}
                >
                  <input type="checkbox" checked={!!layer.visible} onChange={() => onToggleLayerFlag(layer.id, 'visible')} title="Видимость слоя" onClick={(e) => e.stopPropagation()} />
                  <input type="checkbox" checked={!!layer.locked} onChange={() => onToggleLayerFlag(layer.id, 'locked')} title="Блокировка слоя" onClick={(e) => e.stopPropagation()} />
                  <input
                    className="form-control form-control-sm"
                    value={layer.name}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => onRenameLayer(layer.id, e.target.value)}
                  />
                  <span className="muted" style={{ fontSize: 11 }}>{layer.id === activeLayerId ? 'активен' : ''}</span>
                </div>

                {(layerGroups.length > 0 || looseElements.length > 0) && (
                  <div className="svg-layer-elements">
                    {[...layerGroups].reverse().map((group) => {
                      const groupElements = layerElements.filter((el) => el.groupId === group.id);
                      const isGroupSelected = groupElements.length > 0 && groupElements.every((el) => selectedIds.includes(el.id));
                      return (
                        <div key={group.id} className="svg-group-block">
                          <div
                            className={`svg-layer-row svg-group-row ${isGroupSelected ? 'active' : ''}`}
                            onClick={() => onSelectGroup?.(group.id)}
                            style={{ cursor: 'pointer' }}
                            title="Нажмите, чтобы выбрать объекты группы"
                          >
                            <input type="checkbox" checked={group.visible !== false} onChange={() => onToggleGroupFlag(group.id, 'visible')} title="Видимость группы" onClick={(e) => e.stopPropagation()} />
                            <input type="checkbox" checked={!!group.locked} onChange={() => onToggleGroupFlag(group.id, 'locked')} title="Блокировка группы" onClick={(e) => e.stopPropagation()} />
                            <input className="form-control form-control-sm" value={group.name} onClick={(e) => e.stopPropagation()} onChange={(e) => onRenameGroup(group.id, e.target.value)} />
                            <button
                              className="btn btn-sm"
                              onClick={(e) => { e.stopPropagation(); onUngroup(group.id); }}
                              title={groupElements.length === 0 ? 'Удалить пустую группу' : 'Разгруппировать'}
                            >
                              ×
                            </button>
                          </div>
                          {groupElements.length > 0 && (
                            <div className="svg-group-elements">
                              {[...groupElements].reverse().map((el) => renderElementRow(el, true))}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {[...looseElements].reverse().map((el) => renderElementRow(el, false))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
