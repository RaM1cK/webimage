import React, { useState } from 'react';

export default function SvgTopBar({
  docSize,
  onNew,
  onResize,
  onImportClick,
  onExportSvg,
  onExportPdf,
  onExportRaster,
  onExportProject,
  onInsertImageClick,
  onTraceClick,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
}) {
  const [openMenu, setOpenMenu] = useState(null);
  const menus = {
    file: [
      { label: 'Импорт SVG / проекта', action: onImportClick },
      { label: 'Экспорт SVG', action: onExportSvg },
      { label: 'Экспорт PDF', action: onExportPdf },
      { label: 'Экспорт проекта .vdraw', action: onExportProject },
    ],
    raster: [
      { label: 'Вставить изображение', action: onInsertImageClick },
      { label: 'Экспорт PNG', action: () => onExportRaster('image/png') },
      { label: 'Экспорт JPEG', action: () => onExportRaster('image/jpeg') },
      { label: 'Экспорт WebP', action: () => onExportRaster('image/webp') },
      { label: 'Трассировка растра', action: onTraceClick },
    ],
  };

  const run = (menu, action) => {
    setOpenMenu(null);
    action?.();
  };

  return (
    <div className="svg-topbar">
      <button className="btn btn-sm" onClick={onNew} title="Новый холст">Новый</button>
      <div className="svg-menu-wrap">
        <button className="btn btn-sm" onClick={() => setOpenMenu(openMenu === 'file' ? null : 'file')}>Файл ▾</button>
        {openMenu === 'file' && (
          <div className="svg-menu">
            {menus.file.map((item) => <button key={item.label} onClick={() => run('file', item.action)}>{item.label}</button>)}
          </div>
        )}
      </div>
      <div className="svg-menu-wrap">
        <button className="btn btn-sm" onClick={() => setOpenMenu(openMenu === 'raster' ? null : 'raster')}>Растр ▾</button>
        {openMenu === 'raster' && (
          <div className="svg-menu">
            {menus.raster.map((item) => <button key={item.label} onClick={() => run('raster', item.action)}>{item.label}</button>)}
          </div>
        )}
      </div>
      <button className="btn btn-sm" onClick={onUndo} disabled={!canUndo} title="Отмена (Z)">↶</button>
      <button className="btn btn-sm" onClick={onRedo} disabled={!canRedo} title="Повтор (Y / Shift+Z)">↷</button>
      <button className="btn btn-sm ms-auto" onClick={onResize} title="Изменить размер холста">{docSize.width}×{docSize.height} {docSize.unit}</button>
    </div>
  );
}
