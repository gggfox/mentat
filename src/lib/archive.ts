import { DAY_MS } from "../../convex/review/archive";

export function daysLeft(removeAt: number, now: number): number {
  return Math.max(0, Math.ceil((removeAt - now) / DAY_MS));
}

export function archiveBadge(count: number, more: boolean): string {
  return more ? `${count}+` : String(count);
}
