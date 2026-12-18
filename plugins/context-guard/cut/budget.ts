// Big enough to hold the marker, so a field that gets cut can always say where its whole text went.
const FIELD_FLOOR_CHARS = 1000;

function sumOf(counts: number[]): number {
  return counts.reduce((total, count) => total + count, 0);
}

/** Splits the cap over the fields in proportion to their size past a floor, so a short field such as an error stays whole. */
export function allocateBudgets(fieldLengths: number[], capChars: number): number[] {
  const floorChars = Math.min(FIELD_FLOOR_CHARS, Math.floor(capChars / Math.max(fieldLengths.length, 1)));
  const floors = fieldLengths.map(length => Math.min(length, floorChars));
  const overflows = fieldLengths.map((length, index) => length - floors[index]);

  const sharedChars = Math.max(capChars - sumOf(floors), 0);
  const overflowTotal = sumOf(overflows);
  if (overflowTotal <= sharedChars) return [...fieldLengths];

  return floors.map((floor, index) => floor + Math.floor((sharedChars * overflows[index]) / overflowTotal));
}
