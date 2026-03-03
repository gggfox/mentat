import { createFileRoute } from "@tanstack/react-router";
import { HabitTrackerPage } from "@/components/habit-tracker/HabitTrackerPage";

export const Route = createFileRoute("/_tabs/habits")({
  component: HabitTrackerPage,
});
