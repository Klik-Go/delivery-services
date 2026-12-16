/** Pure geometry for the console's SVG charts (attributes only, so the CSP needs no styles). */

/** `points` for an SVG polyline across a width × height box, highest value at the top. */
export function sparklinePoints(values: readonly number[], width: number, height: number): string {
  if (values.length === 0) return "";
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const step = values.length > 1 ? width / (values.length - 1) : 0;
  // A flat series sits mid-height rather than on the floor.
  return values
    .map((value, index) => {
      const x = values.length > 1 ? index * step : width / 2;
      const y = max === min ? height / 2 : height - ((value - min) / span) * height;
      return `${round(x)},${round(y)}`;
    })
    .join(" ");
}

export interface Bar {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Bars for a series across a width × height box with `gap` between bars (0 draws a 1-unit stub). */
export function bars(values: readonly number[], width: number, height: number, gap: number): Bar[] {
  const max = Math.max(1, ...values);
  const slot = values.length > 0 ? width / values.length : 0;
  const barWidth = Math.max(0, slot - gap);
  return values.map((value, index) => {
    const h = value > 0 ? Math.max(2, (value / max) * height) : 1;
    return {
      x: round(index * slot + gap / 2),
      y: round(height - h),
      width: round(barWidth),
      height: round(h),
    };
  });
}

/** Lengths for a stacked bar of `total` units split into parts (rounded, summing to `total`). */
export function stack(parts: readonly number[], total: number): number[] {
  const sum = parts.reduce((a, b) => a + Math.max(0, b), 0);
  if (sum === 0) return parts.map(() => 0);
  const raw = parts.map((part) => (Math.max(0, part) / sum) * total);
  const floored = raw.map(Math.floor);
  let left = total - floored.reduce((a, b) => a + b, 0);
  // Largest remainders get the leftover units so the bar is always exactly full.
  const order = raw
    .map((value, index) => ({ index, rest: value - Math.floor(value) }))
    .sort((a, b) => b.rest - a.rest);
  for (const { index } of order) {
    if (left <= 0) break;
    floored[index] = (floored[index] ?? 0) + 1;
    left -= 1;
  }
  return floored;
}

function round(n: number): number {
  return Math.round(n * 10) / 10;
}
