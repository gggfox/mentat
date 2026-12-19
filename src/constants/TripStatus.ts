import type { TripStatus } from "@/stores/groceryStore";

export const STATUS_STEPS: TripStatus[] = ["planning", "completed"];

export const STATUS_CONFIG: Record<TripStatus, { label: string }> = {
  planning: { label: "Planning" },
  completed: { label: "Completed" },
};
