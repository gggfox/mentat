import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { useTheme } from "@/context/ThemeContext";

export const Route = createFileRoute("/sign-in")({
  component: SignInPage,
});

function SignInPage() {
  const { colors } = useTheme();
  const navigate = useNavigate();
  const { data: session, isPending } = authClient.useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isPending && session) {
      navigate({ to: "/" });
    }
  }, [isPending, session, navigate]);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    await authClient.signIn.email(
      { email, password },
      {
        onSuccess: () => {
          navigate({ to: "/" });
        },
        onError: (ctx) => {
          setError(ctx.error.message ?? "Sign in failed");
          setLoading(false);
        },
      },
    );
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        minHeight: "100vh",
        padding: 24,
        background: colors.background,
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 400,
          background: colors.card,
          borderRadius: 16,
          padding: 32,
          boxShadow: `0 2px 12px ${colors.shadow}14`,
        }}
      >
        <h1
          style={{
            fontSize: 28,
            fontWeight: 700,
            color: colors.text,
            textAlign: "center",
            marginBottom: 8,
          }}
        >
          Welcome back
        </h1>
        <p
          style={{
            fontSize: 15,
            color: colors.textSecondary,
            textAlign: "center",
            marginBottom: 28,
          }}
        >
          Sign in to your account
        </p>

        {error && (
          <div
            style={{
              background: "#ff4d4f18",
              border: "1px solid #ff4d4f44",
              borderRadius: 8,
              padding: "10px 14px",
              marginBottom: 16,
              color: "#ff4d4f",
              fontSize: 14,
            }}
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSignIn}>
          <label
            htmlFor="signin-email"
            style={{
              display: "block",
              fontSize: 13,
              fontWeight: 600,
              color: colors.textSecondary,
              marginBottom: 6,
            }}
          >
            Email
          </label>
          <input
            id="signin-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            style={{
              width: "100%",
              padding: "12px 14px",
              borderRadius: 10,
              border: `1px solid ${colors.border}`,
              background: colors.background,
              color: colors.text,
              fontSize: 16,
              marginBottom: 16,
              outline: "none",
              boxSizing: "border-box",
            }}
          />

          <label
            htmlFor="signin-password"
            style={{
              display: "block",
              fontSize: 13,
              fontWeight: 600,
              color: colors.textSecondary,
              marginBottom: 6,
            }}
          >
            Password
          </label>
          <input
            id="signin-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            style={{
              width: "100%",
              padding: "12px 14px",
              borderRadius: 10,
              border: `1px solid ${colors.border}`,
              background: colors.background,
              color: colors.text,
              fontSize: 16,
              marginBottom: 24,
              outline: "none",
              boxSizing: "border-box",
            }}
          />

          <button
            type="submit"
            disabled={loading}
            style={{
              width: "100%",
              padding: "14px 0",
              borderRadius: 10,
              border: "none",
              background: loading ? colors.disabled : colors.accent,
              color: colors.iconOnAccent,
              fontSize: 16,
              fontWeight: 600,
              cursor: loading ? "not-allowed" : "pointer",
            }}
          >
            {loading ? "Signing in..." : "Sign in"}
          </button>
        </form>

        <p
          style={{
            textAlign: "center",
            marginTop: 20,
            fontSize: 14,
            color: colors.textSecondary,
          }}
        >
          Don't have an account?{" "}
          <Link
            to="/sign-up"
            style={{
              color: colors.accent,
              fontWeight: 600,
              textDecoration: "none",
            }}
          >
            Sign up
          </Link>
        </p>
      </div>
    </div>
  );
}
