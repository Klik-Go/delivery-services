/** 1130 m → "1.1 km"; under a kilometre it stays in metres, rounded to 50 m. */
export function formatDistance(meters: number): string {
  return meters < 1000
    ? `${String(Math.max(50, Math.round(meters / 50) * 50))} m`
    : `${(meters / 1000).toFixed(1)} km`;
}
