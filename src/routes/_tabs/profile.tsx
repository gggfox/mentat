import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Sun, Moon, Monitor, LogOut, type LucideIcon } from "lucide-react";
import { useTheme, type ThemeMode } from "@/context/ThemeContext";
import { authClient } from "@/lib/auth-client";
import { useGroceryStore } from "@/stores/groceryStore";
import { Role, useRole } from "@/hooks/useRole";
import { Button, Panel, Skeleton, SkeletonGroup } from "@/components/ui";
import { ScreenHeader } from "@/components/ScreenHeader";
import { AccessTokens } from "@/components/AccessTokens";
import { ConnectedClients } from "@/components/ConnectedClients";
import "@/styles/profile.css";

export const Route = createFileRoute("/_tabs/profile")({
  component: ProfileScreen,
});

const themeModes: { value: ThemeMode; label: string; icon: LucideIcon }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

function ThemeModeControl({ value, onChange }: Readonly<{ value: ThemeMode; onChange: (mode: ThemeMode) => void }>) {
  return (
    <div className="theme-modes">
      {themeModes.map(({ value: mode, label, icon: Icon }) => (
        <button
          key={mode}
          type="button"
          className="theme-mode"
          aria-pressed={value === mode}
          onClick={() => onChange(mode)}
        >
          <Icon size={16} aria-hidden />
          {label}
        </button>
      ))}
    </div>
  );
}

function ProfileScreen() {
  const { mode, setMode } = useTheme();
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
          void navigate({ to: "/sign-in" });
        },
      },
    });
  };

  const user = session?.user;

  return (
    <div className="screen">
      <ScreenHeader title="Profile" />
      <div className="scroll-area">
        <div className="profile-column">
          <div className="profile-stack">
            <Panel>
              <h2 className="profile-heading">Account</h2>
              {isPending && (
                <SkeletonGroup label="Loading the account" className="profile-account">
                  <Skeleton className="profile-avatar" />
                  <div className="profile-who profile-who-loading">
                    <Skeleton width="10ch" height="1.2em" />
                    <Skeleton width="22ch" />
                    <Skeleton width="7ch" />
                  </div>
                </SkeletonGroup>
              )}

              {!isPending && user && (
                <>
                  <div className="profile-account">
                    <div className="profile-avatar" aria-hidden="true">
                      {(user.name.trim()[0] ?? "?").toUpperCase()}
                    </div>
                    <div className="profile-who">
                      <span className="profile-name">{user.name}</span>
                      <p className="profile-email">{user.email}</p>
                      {role === Role.Admin && <span className="profile-badge">Admin</span>}
                    </div>
                  </div>
                  <div className="profile-actions">
                    <Button variant="secondary" icon={LogOut} onClick={handleSignOut}>
                      Sign out
                    </Button>
                  </div>
                </>
              )}

              {!isPending && !user && (
                <>
                  <span className="profile-name">Guest User</span>
                  <p className="profile-note" style={{ marginTop: 8 }}>
                    Sign in to track your orders and manage your account.
                  </p>
                  <Link to="/sign-in" className="auth-link">
                    Sign in
                  </Link>
                </>
              )}
            </Panel>

            <Panel>
              <h2 className="profile-heading">Appearance</h2>
              <ThemeModeControl value={mode} onChange={setMode} />
            </Panel>
          </div>

          {role === Role.Admin && (
            <div className="profile-stack">
              <AccessTokens />
              <ConnectedClients />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
