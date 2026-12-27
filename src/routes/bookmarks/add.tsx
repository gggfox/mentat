import { createFileRoute } from "@tanstack/react-router";
import { AddWindow } from "@/components/bookmarks/AddWindow";

export const Route = createFileRoute("/bookmarks/add")({
  component: AddWindow,
});
