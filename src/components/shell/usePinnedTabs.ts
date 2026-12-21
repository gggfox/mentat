import { useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { authClient } from "@/lib/auth-client";
import { parseSavedPins } from "./tabPins";

export function useSavedPins() {
  const { data: session } = authClient.useSession();
  return parseSavedPins(useQuery(api.tabPreferences.getPinned, session ? undefined : "skip"));
}

export function useSetPinnedTabs() {
  return useMutation(api.tabPreferences.setPinned).withOptimisticUpdate((store, { pinned }) => {
    store.setQuery(api.tabPreferences.getPinned, {}, pinned);
  });
}
