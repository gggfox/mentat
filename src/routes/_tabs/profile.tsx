import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { User, Sun, Moon, Monitor, LogOut, Loader2 } from "lucide-react";
import { useTheme, type ThemeMode } from "@/context/ThemeContext";
import {
  SegmentedControl,
  type SegmentOption,
} from "@/components/SegmentedControl";
import { authClient } from "@/lib/auth-client";
import { useGroceryStore } from "@/stores/groceryStore";
import { Role, useRole } from "@/hooks/useRole";
import { Button } from "@/components/ui";
import { AccessTokens } from "@/components/AccessTokens";

export const Route = createFileRoute("/_tabs/profile")({
  component: ProfileScreen,
});

const themeModes: SegmentOption<ThemeMode>[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

function ProfileScreen() {
  const { colors, mode, setMode } = useTheme();
  const navigate = useNavigate();
  const { data: session, isPending } = authClient.useSession();
  const role = useRole();

  const handleSignOut = async () => {
    await authClient.signOut({
      fetchOptions: {
        onSuccess: () => {
          localStorage.removeItem("grocery-store");
          localStorage.removeItem("weight-entries");
          useGroceryStore.setState({
            items: [],
            trips: [],
            tripItems: [],
          });
          navigate({ to: "/sign-in" });
        },
      },
    });
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        flex: 1,
        padding: 24,
        background: colors.background,
      }}
    >
      <div
        style={{
          width: 100,
          height: 100,
          borderRadius: 50,
          background: colors.accent,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          marginBottom: 20,
        }}
      >
        <User size={50} color={colors.iconOnAccent} />
      </div>

      {isPending && (
        <Loader2
          size={28}
          className="spin"
          color={colors.accent}
          role="status"
          aria-label="Loading"
        />
      )}

      {!isPending && session?.user && (
        <>
          <span
            style={{ fontSize: 22, fontWeight: 700, color: colors.text }}
          >
            {session.user.name}
          </span>
          <p
            style={{
              fontSize: 15,
              color: colors.textSecondary,
              marginTop: 4,
              textAlign: "center",
            }}
          >
            {session.user.email}
          </p>
          {role === Role.Admin && (
            <span
              style={{
                marginTop: 8,
                padding: "2px 10px",
                borderRadius: 10,
                border: `1px solid ${colors.accent}`,
                color: colors.accent,
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              Admin
            </span>
          )}
          <Button
            variant="secondary"
            icon={LogOut}
            onClick={handleSignOut}
            style={{ marginTop: 20, background: colors.card, color: colors.error }}
          >
            Sign out
          </Button>
        </>
      )}

      {!isPending && !session?.user && (
        <>
          <span
            style={{ fontSize: 22, fontWeight: 700, color: colors.text }}
          >
            Guest User
          </span>
          <p
            style={{
              fontSize: 16,
              color: colors.textSecondary,
              marginTop: 8,
              textAlign: "center",
            }}
          >
            Sign in to track your orders and manage your account.
          </p>
          <Link
            to="/sign-in"
            style={{
              marginTop: 20,
              padding: "12px 32px",
              borderRadius: 10,
              background: colors.accent,
              color: colors.iconOnAccent,
              fontSize: 16,
              fontWeight: 600,
              textDecoration: "none",
            }}
          >
            Sign in
          </Link>
        </>
      )}

      <div style={{ marginTop: 40, width: "100%" }}>
        <p
          style={{
            fontSize: 14,
            fontWeight: 600,
            color: colors.textSecondary,
            textTransform: "uppercase",
            letterSpacing: 1,
            marginBottom: 12,
            textAlign: "center",
          }}
        >
          Appearance
        </p>
        <SegmentedControl
          options={themeModes}
          value={mode}
          onChange={setMode}
        />
      </div>

      {role === Role.Admin && <AccessTokens />}
    </div>
  );
}
