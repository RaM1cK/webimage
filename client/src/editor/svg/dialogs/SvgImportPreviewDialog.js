import React from 'react';
import { Modal, svgDataUrl } from './SvgDialogShared';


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
