/** WCAG 2.x contrast helpers (pure). Used by the token contrast test. */
export interface Rgb { r: number; g: number; b: number; a: number }

export function parseColor(value: string): Rgb | null {
  const text = value.trim().toLowerCase();
  const hex = text.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
  if (hex) {
    const raw = hex[1].length === 3 ? hex[1].split('').map(c => c + c).join('') : hex[1];
    return { r: parseInt(raw.slice(0, 2), 16), g: parseInt(raw.slice(2, 4), 16), b: parseInt(raw.slice(4, 6), 16), a: 1 };
  }
  const rgb = text.match(/^rgba?\(\s*(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)(?:\s*[/,]\s*(\d*\.?\d+%?))?\s*\)$/);
  if (rgb) {
    const alpha = rgb[4] === undefined ? 1 : rgb[4].endsWith('%') ? parseFloat(rgb[4]) / 100 : parseFloat(rgb[4]);
    return { r: +rgb[1], g: +rgb[2], b: +rgb[3], a: alpha };
  }
  return null;
}

function channel(value: number): number {
  const s = value / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function luminance(color: Rgb): number {
  return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
}

/** Alpha-composite `fore` over an opaque `back`. */
export function over(fore: Rgb, back: Rgb): Rgb {
  const a = fore.a;
  return { r: fore.r * a + back.r * (1 - a), g: fore.g * a + back.g * (1 - a), b: fore.b * a + back.b * (1 - a), a: 1 };
}

export function contrastRatio(foreground: Rgb, background: Rgb): number {
  const f = foreground.a < 1 ? over(foreground, background) : foreground;
  const l1 = luminance(f);
  const l2 = luminance(background);
  const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}
