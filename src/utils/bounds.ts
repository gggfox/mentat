export { MAX_PRICE, MAX_QUANTITY } from "../../convex/groceries/rules";

export const MAX_WEIGHT_LBS = 2000;

export function parseBounded(text: string, max: number, allowZero = false): number | null {
  const value = Number.parseFloat(text);
  if (!Number.isFinite(value) || value > max) return null;
  if (value < 0 || (value === 0 && !allowZero)) return null;
  return value;
}
