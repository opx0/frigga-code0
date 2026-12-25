export function roundTo(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function computePercentile(values: number[], percentile: number): number | null {
  const clean = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (clean.length === 0) {
    return null;
  }
  const clamped = Math.max(0, Math.min(1, percentile));
  const index = clamped * (clean.length - 1);
  const lowerIdx = Math.floor(index);
  const upperIdx = Math.ceil(index);
  const lower = clean[lowerIdx];
  const upper = clean[upperIdx];
  if (lower === undefined || upper === undefined) {
    return null;
  }
  if (lowerIdx === upperIdx) {
    return lower;
  }
  return lower + (upper - lower) * (index - lowerIdx);
}

export function computeMedian(values: number[]): number | null {
  return computePercentile(values, 0.5);
}
