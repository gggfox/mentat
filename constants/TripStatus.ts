import type { TripStatus } from "@/stores/groceryStore";

export const STATUS_STEPS: TripStatus[] = ["planning", "shopping", "completed"];

export const STATUS_CONFIG: Record<
  TripStatus,
  { label: string; color: string; icon: string }
> = {
  planning: { label: "Planning", color: "#6366f1", icon: "pencil-outline" },
  shopping: { label: "Shopping", color: "#f59e0b", icon: "cart-outline" },
  completed: {
    label: "Completed",
    color: "#22c55e",
    icon: "checkmark-circle-outline",
  },
};
