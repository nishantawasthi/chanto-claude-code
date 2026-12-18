// Big enough to hold the marker, so a field that gets cut can always say where its whole text went.
const FIELD_FLOOR_CHARS = 1000;
// A field this close to the floor is left whole, because cutting it saves almost nothing.
const NEAR_FLOOR_FACTOR = 2;

function sumOf(counts: number[]): number {
  return counts.reduce((total, count) => total + count, 0);
}

function indexOfLargest(counts: number[]): number {
  return counts.reduce((largestIndex, count, index) => (count > counts[largestIndex] ? index : largestIndex), 0);
}

// A field within about twice the floor is given back its whole length, and the largest field pays the difference while it stays above its floor.
function restoreNearFloorFields(fieldLengths: number[], budgets: number[], floorChars: number): number[] {
  const restoredBudgets = [...budgets];
  const largestIndex = indexOfLargest(fieldLengths);

  fieldLengths.forEach((length, index) => {
    const missingChars = length - restoredBudgets[index];
    const isNearFloor = length <= floorChars * NEAR_FLOOR_FACTOR;
    if (index === largestIndex || !isNearFloor || missingChars <= 0) return;
    if (restoredBudgets[largestIndex] - missingChars < Math.min(floorChars, fieldLengths[largestIndex])) return;

    restoredBudgets[index] = length;
    restoredBudgets[largestIndex] -= missingChars;
  });

  return restoredBudgets;
}

/** Splits the cap over the fields in proportion to their size past a floor, so a short field such as an error stays whole. */
export function allocateBudgets(fieldLengths: number[], capChars: number): number[] {
  const floorChars = Math.min(FIELD_FLOOR_CHARS, Math.floor(capChars / Math.max(fieldLengths.length, 1)));
  const floors = fieldLengths.map(length => Math.min(length, floorChars));
  const overflows = fieldLengths.map((length, index) => length - floors[index]);

  const sharedChars = Math.max(capChars - sumOf(floors), 0);
  const overflowTotal = sumOf(overflows);
  if (overflowTotal <= sharedChars) return [...fieldLengths];

  const proportionalBudgets = floors.map((floor, index) => floor + Math.floor((sharedChars * overflows[index]) / overflowTotal));
  return restoreNearFloorFields(fieldLengths, proportionalBudgets, floorChars);
}
