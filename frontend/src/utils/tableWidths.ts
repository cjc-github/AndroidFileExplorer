/**
 * Distribute a container's width across columns with minimum widths.
 *
 * When the container is narrower than the sum of the minimums, the minimums
 * are kept (the table scrolls horizontally inside its own box). Otherwise the
 * extra space is shared equally, with the rounding remainder added to the
 * first column so the widths add up to the container exactly.
 */
export function distributeColumnWidths(
  minWidths: readonly number[],
  containerWidth: number,
): number[] {
  if (minWidths.length === 0) return [];
  const totalMin = minWidths.reduce((sum, width) => sum + width, 0);
  const extra = Math.max(0, Math.ceil(containerWidth) - totalMin);
  if (extra === 0) return [...minWidths];
  const perColumn = Math.floor(extra / minWidths.length);
  const remainder = extra - perColumn * minWidths.length;
  return minWidths.map(
    (min, index) => min + perColumn + (index === 0 ? remainder : 0),
  );
}
