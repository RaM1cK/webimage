import React from 'react';
import { buildDefsMarkup, transformToSvgString } from './svgUtils';

function animationNodes(animations = []) {
  return animations.map((animation, index) => {
    const { id, type, transformType, ...attrs } = animation;
    const tag = /^animate(Motion|Transform)?$/i.test(String(type || '')) ? String(type) : 'animate';
    if (tag.toLowerCase() === 'animatetransform') {
      attrs.type = transformType || attrs.type || 'translate';
      attrs.attributeName = attrs.attributeName || 'transform';
    }
    const clean = {};
    Object.entries(attrs).forEach(([k, v]) => {
      if (v === undefined || v === null || v === '') return;
      clean[k] = v;
    });
    return React.createElement(tag, { key: id || index, ...clean });
  });
}

function commonProps(element, activeTool) {
  const attrs = { ...(element.attrs || {}) };
  const textAlign = attrs.textAlign;
  const textAnchor = attrs.textAnchor;
  delete attrs.textAlign;
  delete attrs.textAnchor;
  const filter = element.effects?.length ? `url(#fx_${element.id})` : attrs.filter;
  return {
    ...attrs,
    ...(textAnchor || textAlign ? { textAnchor: textAnchor || textAlign } : {}),
    id: element.id,
    filter,
    transform: transformToSvgString(element.transform),
    'data-id': element.id,
    visibility: element.helper ? 'hidden' : attrs.visibility,
    pointerEvents: element.locked ? 'none' : attrs.pointerEvents,
    style: { cursor: activeTool === 'select' && !element.locked ? 'move' : 'default' },
  };
}

export function renderSvgElement(element, activeTool) {
  const props = commonProps(element, activeTool);
  const children = animationNodes(element.animations);

  switch (element.type) {
    case 'rect':
      return <rect key={element.id} {...props} x={element.attrs.x} y={element.attrs.y} width={element.attrs.width} height={element.attrs.height} rx={element.attrs.rx || 0} ry={element.attrs.ry ?? element.attrs.rx ?? 0}>{children}</rect>;
    case 'ellipse':
      return <ellipse key={element.id} {...props} cx={element.attrs.cx} cy={element.attrs.cy} rx={element.attrs.rx} ry={element.attrs.ry}>{children}</ellipse>;
    case 'circle':
      return <circle key={element.id} {...props} cx={element.attrs.cx} cy={element.attrs.cy} r={element.attrs.r}>{children}</circle>;
    case 'line':
      return <line key={element.id} {...props} x1={element.attrs.x1} y1={element.attrs.y1} x2={element.attrs.x2} y2={element.attrs.y2}>{children}</line>;
    case 'polyline':
      return <polyline key={element.id} {...props} points={element.attrs.points}>{children}</polyline>;
    case 'polygon':
    case 'star':
      return <polygon key={element.id} {...props} points={element.attrs.points}>{children}</polygon>;
    case 'path':
      return <path key={element.id} {...props} d={element.attrs.d}>{children}</path>;
    case 'image':
      return <image key={element.id} {...props} href={element.attrs.href} x={element.attrs.x} y={element.attrs.y} width={element.attrs.width} height={element.attrs.height}>{children}</image>;
    case 'text': {
      const textProps = { ...props };
      delete textProps.textPathHref;
      delete textProps.textPathStartOffset;
      const textChildren = element.textPath?.href ? (
        <textPath href={element.textPath.href} xlinkHref={element.textPath.href} startOffset={element.textPath.startOffset || '0%'} method={element.textPath.method} spacing={element.textPath.spacing}>
          {element.text}
        </textPath>
      ) : element.text;
      return (
        <text key={element.id} {...textProps} x={element.attrs.x} y={element.attrs.y} fontSize={element.attrs.fontSize || 16} fontFamily={element.attrs.fontFamily || 'Roboto'}>
          {textChildren}
          {children}
        </text>
      );
    }
    default:
      return null;
  }
}

export function renderSvgDocument(canvasObj, activeTool, selectedIds = []) {
  const defsMarkup = buildDefsMarkup(canvasObj);
  const layerOrder = canvasObj.layers.map((layer) => layer.id);
  const selectionSet = new Set(selectedIds);
  const layerNodes = canvasObj.layers.map((layer) => {
    const layerElements = canvasObj.elements.filter((element) => element.layer === layer.id);
    const loose = layerElements.filter((element) => !element.groupId);
    const groups = canvasObj.groups.filter((group) => group.layer === layer.id);

    const groupNodes = groups.map((group) => {
      const children = layerElements
        .filter((element) => element.groupId === group.id)
        .map((element) => renderSvgElement(element, activeTool));
      return (
        <g
          key={group.id}
          id={group.id}
          display={group.visible === false ? 'none' : undefined}
          transform={transformToSvgString(group.transform)}
          pointerEvents={group.locked ? 'none' : undefined}
          className={selectionSet.has(group.id) ? 'svg-group-selected' : undefined}
        >
          {children}
        </g>
      );
    });

    return (
      <g key={layer.id} id={layer.id} display={layer.visible === false ? 'none' : undefined}
            pointerEvents={layer.locked ? 'none' : undefined}>
        {loose.map((element) => renderSvgElement(element, activeTool))}
        {groupNodes}
      </g>
    );
  });

  const orphanElements = canvasObj.elements.filter((element) => !layerOrder.includes(element.layer));
  return (
    <>
      <defs dangerouslySetInnerHTML={{ __html: defsMarkup }} />
      {layerNodes}
      {orphanElements.map((element) => renderSvgElement(element, activeTool))}
    </>
  );
}
