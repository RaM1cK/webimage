import React from 'react';

function getOverlayStyle(canvas, selection) {
  if (!canvas || !selection) return null;
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;

  const sx = rect.width / canvas.width;
  const sy = rect.height / canvas.height;

  return {
    position: 'absolute',
    left: `${selection.x * sx}px`,
    top: `${selection.y * sy}px`,
    width: `${selection.w * sx}px`,
    height: `${selection.h * sy}px`,
    border: '1px dashed #fff',
    background: 'rgba(255,255,255,0.08)',
    pointerEvents: 'none',
    boxSizing: 'border-box',
  };
}

export default function RasterCanvasView({
  canvasRef,
  activeTool,
  selection,
  maskPath,
  onMouseDown,
  onMouseMove,
  onMouseUp,
}) {
  const canvas = canvasRef.current;
  const overlayStyle = getOverlayStyle(canvas, selection);
  const viewBox = canvas ? `0 0 ${canvas.width} ${canvas.height}` : '0 0 1 1';

  return (
    <div className="canvas-wrap">
      <div style={{ position: 'relative', display: 'inline-block', lineHeight: 0 }}>
        <canvas
          ref={canvasRef}
          style={{
            maxWidth: '100%',
            maxHeight: '100%',
            background: '#222',
            cursor: activeTool === 'crop' || activeTool === 'maskCrop' ? 'crosshair' : 'default',
            display: 'block',
          }}
          onMouseDown={onMouseDown}
          onMouseMove={onMouseMove}
          onMouseUp={onMouseUp}
          onMouseLeave={onMouseUp}
        />
        {overlayStyle && <div style={overlayStyle} />}
        {maskPath && (
          <svg
            viewBox={viewBox}
            preserveAspectRatio="none"
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
          >
            <path
              d={maskPath}
              fill="rgba(255,255,255,0.12)"
              stroke="#fff"
              strokeWidth="1"
              strokeDasharray="4 3"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        )}
      </div>
    </div>
  );
}
