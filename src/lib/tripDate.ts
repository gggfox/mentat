import { toDate } from "../../convex/lib/time";

export function formatTripDate(timestamp: number): string {
  return toDate(timestamp).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
