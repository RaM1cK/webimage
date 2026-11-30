export const XLINK_NS = 'http://www.w3.org/1999/xlink';

export const INKSCAPE_NS = 'http://www.inkscape.org/namespaces/inkscape';

export const SODIPODI_NS = 'http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd';

export const SHAPE_TAGS = new Set([
  'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'star', 'path', 'image', 'text',
]);

export const UNSUPPORTED_MESSAGES = {
  foreignobject: 'Элементы <foreignObject> не поддерживаются и пропущены',
  video: 'Видео не поддерживается и пропущено',
  audio: 'Аудио не поддерживается и пропущено',
  script: 'Скрипты удалены из соображений безопасности',
  iframe: 'Встроенные фреймы удалены',
  use: 'Элементы <use> не поддерживаются и пропущены',
  symbol: 'Символы <symbol> не поддерживаются и пропущены',
  marker: 'Маркеры <marker> не поддерживаются и пропущены',
  clippath: 'Обрезка <clipPath> не поддерживается и пропущена',
  mask: 'Маски <mask> не поддерживаются и пропущены',
  style: 'Встроенные стили <style> пропущены',
  object: 'Встроенные объекты удалены',
  embed: 'Встроенные объекты удалены',
};

export const STRIP_FROM_PREVIEW = new Set([
  'script', 'foreignobject', 'style', 'iframe', 'video', 'audio', 'object', 'embed',
]);

export const NUMERIC_ATTRS = new Set([
  'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry',
  'width', 'height', 'dx', 'dy', 'strokeWidth', 'strokeOpacity', 'fillOpacity',
  'opacity', 'fontSize', 'letterSpacing', 'wordSpacing', 'strokeMiterlimit',
]);

export const PX_PER_UNIT = {
  '': 1, px: 1, mm: 96 / 25.4, cm: 96 / 2.54, in: 96, pt: 96 / 72,
  pc: 16, q: 96 / 101.6, em: 16, rem: 16, ex: 8,
};

export const FE_CANONICAL = {
  fegaussianblur: 'feGaussianBlur', feoffset: 'feOffset', feflood: 'feFlood',
  feblend: 'feBlend', fecomposite: 'feComposite', femerge: 'feMerge',
  femergenode: 'feMergeNode', fecolormatrix: 'feColorMatrix',
  fecomponenttransfer: 'feComponentTransfer', fefuncr: 'feFuncR',
  fefuncg: 'feFuncG', fefuncb: 'feFuncB', fefunca: 'feFuncA',
  fedropshadow: 'feDropShadow', fedisplacementmap: 'feDisplacementMap',
  femorphology: 'feMorphology', feturbulence: 'feTurbulence',
  fespecularlighting: 'feSpecularLighting', fediffuselighting: 'feDiffuseLighting',
  fepointlight: 'fePointLight', fedistantlight: 'feDistantLight',
  fespotlight: 'feSpotLight', feimage: 'feImage',
};
