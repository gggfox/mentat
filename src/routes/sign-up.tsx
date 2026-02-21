import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { useTheme } from "@/context/ThemeContext";

export const Route = createFileRoute("/sign-up")({
  component: SignUpPage,
});

function SignUpPage() {
  const { colors } = useTheme();
  const navigate = useNavigate();
  const { data: session, isPending } = authClient.useSession();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isPending && session) {
      navigate({ to: "/" });
    }
  }, [isPending, session, navigate]);

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    await authClient.signUp.email(
      { name, email, password },
      {
        onSuccess: () => {
          navigate({ to: "/" });
        },
        onError: (ctx) => {
          setError(ctx.error.message ?? "Sign up failed");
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
          Create account
        </h1>
        <p
          style={{
            fontSize: 15,
            color: colors.textSecondary,
            textAlign: "center",
            marginBottom: 28,
          }}
        >
          Sign up to get started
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

        <form onSubmit={handleSignUp}>
          <label
            htmlFor="signup-name"
            style={{
              display: "block",
              fontSize: 13,
              fontWeight: 600,
              color: colors.textSecondary,
              marginBottom: 6,
            }}
          >
            Name
          </label>
          <input
            id="signup-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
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
            htmlFor="signup-email"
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
            id="signup-email"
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
            htmlFor="signup-password"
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
            id="signup-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={8}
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
            {loading ? "Creating account..." : "Sign up"}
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
          Already have an account?{" "}
          <Link
            to="/sign-in"
            style={{
              color: colors.accent,
              fontWeight: 600,
              textDecoration: "none",
            }}
          >
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
