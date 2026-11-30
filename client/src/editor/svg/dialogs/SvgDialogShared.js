import React from 'react';
import { cssColorToHex } from '../svgUtils';


export function Modal({ title, children, onClose, footer, wide }) {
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

export function svgDataUrl(markup) {
  return `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(markup || '<svg xmlns="http://www.w3.org/2000/svg"></svg>')))}`;
}

export function colorInputValue(color) {
  return cssColorToHex(color, '#ffffff');
}
