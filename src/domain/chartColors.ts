const palette = [
  '#e44f73',
  '#5177c8',
  '#c99035',
  '#38988c',
  '#9173c2',
  '#cf7546',
  '#6c8c51',
  '#aa6790',
];
/** Avoid hash collisions between visible categories; allocation ignores value order. */
export function chartColors(ids: string[]) {
  const colors = new Map<string, string>(),
    used = new Set<number>();
  for (const [index, id] of [...new Set(ids)].sort().entries()) {
    let hash = 0;
    for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
    let slot = hash % palette.length;
    if (used.size < palette.length) {
      while (used.has(slot)) slot = (slot + 1) % palette.length;
      used.add(slot);
      colors.set(id, palette[slot]);
    } else colors.set(id, `hsl(${Math.round(index * 137.508) % 360} 48% 54%)`);
  }
  return colors;
}
