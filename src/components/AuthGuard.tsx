import { type ReactNode, useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Loader2 } from "@/components/ui/icons";
import { authClient } from "@/lib/auth-client";
import "@/components/ui/ui.css";

export function AuthGuard({ children }: Readonly<{ children: ReactNode }>) {
  const { data: session, isPending } = authClient.useSession();
  const navigate = useNavigate();

  useEffect(() => {
    if (!isPending && !session) {
      void navigate({ to: "/sign-in" });
    }
  }, [isPending, session, navigate]);

  if (isPending) {
    return (
      <div className="guard-loading">
        <Loader2 size={32} className="spin" role="status" aria-label="Loading" />
      </div>
    );
  }

  if (!session) return null;

  return <>{children}</>;
}
