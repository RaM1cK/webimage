import opentype from 'opentype.js';

// Only Roboto is bundled as real outline data; the other entries are system-font
// fallbacks for <text> rendering and are outlined with Roboto when converted.
const FONT_FILES = {
  latin: 'roboto-latin-400-normal.woff',
  cyrillic: 'roboto-cyrillic-400-normal.woff',
};

const LINE_HEIGHT = 1.2;

let fontsPromise = null;

export function getFontOptions() {
  return [
    { value: 'Roboto', label: 'Roboto (кириллица и латиница)' },
    { value: 'Arial', label: 'Arial' },
    { value: 'Georgia', label: 'Georgia' },
    { value: 'Times New Roman', label: 'Times New Roman' },
    { value: 'Courier New', label: 'Courier New' },
    { value: 'Verdana', label: 'Verdana' },
    { value: 'Impact', label: 'Impact' },
  ];
}

function fontUrl(fileName) {
  return `${process.env.PUBLIC_URL || ''}/fonts/${fileName}`;
}

async function fetchFont(fileName) {
  const url = fontUrl(fileName);
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Не удалось загрузить шрифт ${url}: ${response.status}`);
  }
  return opentype.parse(await response.arrayBuffer());
}

export function loadRobotoFonts() {
  if (!fontsPromise) {
    fontsPromise = Promise.all([fetchFont(FONT_FILES.latin), fetchFont(FONT_FILES.cyrillic)])
      .then(([latin, cyrillic]) => ({ latin, cyrillic }))
      .catch((error) => {
        fontsPromise = null; // allow a retry after a network error
        throw error;
      });
  }
  return fontsPromise;
}

function getGlyph(font, char) {
  const index = font.charToGlyphIndex(char);
  if (!index) return null;
  // charToGlyphIndex() returns a number; the glyph itself lives in font.glyphs.
  return font.glyphs.get(index) || font.charToGlyph(char);
}

function selectFontAndGlyph(char, latin, cyrillic) {
  const cyrillicGlyph = getGlyph(cyrillic, char);
  if (cyrillicGlyph) return { font: cyrillic, glyph: cyrillicGlyph };
  const latinGlyph = getGlyph(latin, char);
  if (latinGlyph) return { font: latin, glyph: latinGlyph };
  return null;
}

function glyphAdvance(font, glyph, fontSize) {
  return (glyph.advanceWidth || 0) * fontSize / font.unitsPerEm;
}

function alignFactor(textAlign) {
  switch (textAlign) {
    case 'middle':
    case 'center':
      return -0.5;
    case 'end':
    case 'right':
      return -1;
    default:
      return 0;
  }
}

/**
 * Convert text to a single SVG path `d` string using the embedded Roboto subsets.
 * Newlines start a new line; each line is aligned independently.
 */
export async function textToPathData(
  text,
  { x = 0, y = 0, fontSize = 24, fontFamily = 'Roboto', letterSpacing = 0, textAlign = 'start' } = {},
) {
  if (text == null || text === '') return '';

  const { latin, cyrillic } = await loadRobotoFonts();
  void fontFamily; // non-Roboto families have no embedded outlines, use Roboto here

  const size = Number(fontSize) || 24;
  const spacing = Number(letterSpacing) || 0;
  const startX = Number(x) || 0;
  const startY = Number(y) || 0;
  const factor = alignFactor(textAlign);
  const lines = String(text).split(/\r\n|\r|\n/);
  const pathParts = [];

  lines.forEach((line, lineIndex) => {
    const chars = Array.from(line);
    const selected = chars.map((char) => selectFontAndGlyph(char, latin, cyrillic));
    const advances = selected.map((entry) => (entry ? glyphAdvance(entry.font, entry.glyph, size) : 0));
    const lineWidth = advances.reduce((sum, advance) => sum + advance, 0)
      + spacing * Math.max(0, chars.length - 1);

    let cursorX = startX + lineWidth * factor;
    const cursorY = startY + lineIndex * size * LINE_HEIGHT;

    chars.forEach((char, index) => {
      const entry = selected[index];
      if (entry) {
        const d = entry.font.getPath(char, cursorX, cursorY, size).toPathData(2);
        if (d) pathParts.push(d);
      }
      cursorX += advances[index] + spacing;
    });
  });

  return pathParts.join(' ');
}

function round(value) {
  return Number(value.toFixed(2));
}

/**
 * Full clockwise circle path for <textPath>, split into two 180-degree arcs.
 * `startAngle` is in radians (0 = rightmost point of the circle).
 */
export function makeCircularTextPath(cx, cy, radius, startAngle = 0) {
  const centerX = Number(cx) || 0;
  const centerY = Number(cy) || 0;
  const r = Math.abs(Number(radius) || 0);
  const angle = Number(startAngle) || 0;
  const pointAt = (a) => `${round(centerX + r * Math.cos(a))} ${round(centerY + r * Math.sin(a))}`;
  const start = pointAt(angle);
  const half = pointAt(angle + Math.PI);
  const arc = `A${round(r)} ${round(r)} 0 0 1`;

  return `M${start} ${arc} ${half} ${arc} ${start}`;
}
