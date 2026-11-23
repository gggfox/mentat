import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { Role } from "../../convex/lib";
import { authClient } from "@/lib/auth-client";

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
