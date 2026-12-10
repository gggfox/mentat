import { type ReactNode, useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import { authClient } from "@/lib/auth-client";
import { useTheme } from "@/context/ThemeContext";

export function AuthGuard({ children }: Readonly<{ children: ReactNode }>) {
  const { data: session, isPending } = authClient.useSession();
  const navigate = useNavigate();
  const { colors } = useTheme();

  useEffect(() => {
    if (!isPending && !session) {
      void navigate({ to: "/sign-in" });
    }
  }, [isPending, session, navigate]);

  if (isPending) {
    return (
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          height: "100vh",
          background: colors.background,
        }}
      >
        <div
          style={{
            width: 32,
            height: 32,
            border: `3px solid ${colors.border}`,
            borderTopColor: colors.accent,
            borderRadius: "50%",
            animation: "spin 0.8s linear infinite",
          }}
        />
      </div>
    );
  }

  if (!session) return null;

  return <>{children}</>;
}
