/**
 * AutoCAD Color Index → CSS color. Indices 1–9 and 250–255 are exact standard values;
 * 10–249 follow the standard hue/shade layout (24 hues × 5 brightness × 2 saturation).
 */
const BASE: Record<number, string> = {
  1: '#ff0000',
  2: '#ffff00',
  3: '#00ff00',
  4: '#00ffff',
  5: '#0000ff',
  6: '#ff00ff',
  7: '#ffffff',
  8: '#808080',
  9: '#c0c0c0',
  250: '#333333',
  251: '#505050',
  252: '#696969',
  253: '#828282',
  254: '#bebebe',
  255: '#ffffff',
};

export function aciToCss(index: number): string {
  const exact = BASE[index];
  if (exact) return exact;
  if (index < 10 || index > 249) return '#ffffff';
  const hue = Math.floor((index - 10) / 10) * 15;
  const sub = index % 10;
  const value = [1, 0.8, 0.6, 0.5, 0.3][Math.floor(sub / 2)] ?? 1;
  const sat = sub % 2 === 0 ? 1 : 0.5;
  return hsvToCss(hue, sat, value);
}

function hsvToCss(h: number, s: number, v: number): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))));
  };
  return `rgb(${f(5)}, ${f(3)}, ${f(1)})`;
}
