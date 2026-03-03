import type { TripStatus } from "@/stores/groceryStore";

export const STATUS_STEPS: TripStatus[] = ["planning", "completed"];

export const STATUS_CONFIG: Record<
  TripStatus,
  { label: string; color: string; icon: string }
> = {
  planning: { label: "Planning", color: "#F97316", icon: "pencil" },
  completed: { label: "Completed", color: "#22c55e", icon: "check-circle" },
};
