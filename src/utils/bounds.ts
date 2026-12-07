export const MAX_WEIGHT_LBS = 2000;
export const MAX_QUANTITY = 9999;
export const MAX_PRICE = 100000;

export function parseBounded(
  text: string,
  max: number,
  allowZero = false
): number | null {
  const value = Number.parseFloat(text);
  if (!Number.isFinite(value) || value > max) return null;
  if (value < 0 || (value === 0 && !allowZero)) return null;
  return value;
}
