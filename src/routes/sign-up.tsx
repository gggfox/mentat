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

        <button
          type="button"
          onClick={() =>
            authClient.signIn.social({
              provider: "google",
              callbackURL: "/",
            })
          }
          style={{
            width: "100%",
            padding: "12px 0",
            borderRadius: 10,
            border: `1px solid ${colors.border}`,
            background: colors.background,
            color: colors.text,
            fontSize: 15,
            fontWeight: 600,
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 10,
            marginBottom: 20,
          }}
        >
          <svg width="20" height="20" viewBox="0 0 48 48">
            <path
              fill="#EA4335"
              d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
            />
            <path
              fill="#4285F4"
              d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
            />
            <path
              fill="#FBBC05"
              d="M10.53 28.59a14.5 14.5 0 0 1 0-9.18l-7.98-6.19a24.01 24.01 0 0 0 0 21.56l7.98-6.19z"
            />
            <path
              fill="#34A853"
              d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
            />
          </svg>
          Continue with Google
        </button>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            marginBottom: 20,
          }}
        >
          <div
            style={{ flex: 1, height: 1, background: colors.border }}
          />
          <span
            style={{
              fontSize: 13,
              color: colors.textSecondary,
              fontWeight: 500,
            }}
          >
            or
          </span>
          <div
            style={{ flex: 1, height: 1, background: colors.border }}
          />
        </div>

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
