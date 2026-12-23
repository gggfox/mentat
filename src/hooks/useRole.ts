import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { Role } from "../../convex/lib";
import { authClient } from "@/lib/auth-client";
import { ROLE_STORAGE_PREFIX } from "@/lib/roleCache";
import { safeSetItem } from "@/lib/safeStorage";

export { Role };

/**
 * Gets the Role of the current user.
 * Returns undefined while the Role loads or when no user is signed in.
 */
export function useRole(): Role | undefined {
  const { data: session } = authClient.useSession();
  const role = useQuery(api.userRoles.getCurrent, session ? undefined : "skip");
  return role ?? undefined;
}

function isRole(value: unknown): value is Role {
  return value === Role.Admin || value === Role.Member;
}

function storageKey(userId: string): string {
  return `${ROLE_STORAGE_PREFIX}${userId}`;
}

function readRole(userId: string): Role | undefined {
  try {
    const saved = localStorage.getItem(storageKey(userId));
    return isRole(saved) ? saved : undefined;
  } catch {
    return undefined;
  }
}

export function useDisplayRole(): Role | undefined {
  const { data: session } = authClient.useSession();
  const live = useRole();
  const userId = session?.user.id;
  if (!userId) return live;
  if (live === undefined) return readRole(userId);
  if (readRole(userId) !== live) safeSetItem(storageKey(userId), live);
  return live;
}
