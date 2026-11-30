export const SHAPE_TOOLS = new Set(['rect', 'ellipse', 'line', 'polyline', 'polygon', 'star', 'path', 'text']);

export const TOOL_SHORTCUTS = {
  KeyV: 'select',
  KeyR: 'rect',
  KeyE: 'ellipse',
  KeyL: 'line',
  KeyP: 'polygon',
  KeyO: 'polyline',
  KeyB: 'path',
  KeyS: 'star',
  KeyT: 'text',
};

export const EFFECT_TYPES = [
  { value: 'blur', label: 'Размытие' },
  { value: 'shadow', label: 'Тень' },
  { value: 'innerGlow', label: 'Внутреннее свечение' },
  { value: 'outerGlow', label: 'Внешнее свечение' },
  { value: 'emboss', label: 'Рельеф' },
  { value: 'invert', label: 'Инверсия' },
  { value: 'neon', label: 'Неон' },
  { value: 'chrome', label: 'Хром' },
  { value: 'smoke', label: 'Дым' },
];
