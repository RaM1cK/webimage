import React from 'react';
import { ToolIcon } from '../../components/Icons';

export default function SvgToolbar({ tools, activeTool, onSelectTool }) {
  return (
    <div className="toolbar">
      {tools.map((tool) => (
        <button
          key={tool.name}
          className={`tool-btn ${activeTool === tool.name ? 'active' : ''}`}
          onClick={() => onSelectTool(tool.name)}
          type="button"
          title={tool.tooltip}
        >
          <ToolIcon type={tool.icon} />
        </button>
      ))}
    </div>
  );
}
