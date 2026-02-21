import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { useTheme } from "@/context/ThemeContext";

export const Route = createFileRoute("/forgot-password")({
  component: ForgotPasswordPage,
});

function ForgotPasswordPage() {
  const { colors } = useTheme();
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    const { error } = await authClient.requestPasswordReset({
      email,
      redirectTo: "/reset-password",
    });

    if (error) {
      setError(error.message ?? "Something went wrong");
      setLoading(false);
    } else {
      setSent(true);
      setLoading(false);
    }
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
          Reset password
        </h1>
        <p
          style={{
            fontSize: 15,
            color: colors.textSecondary,
            textAlign: "center",
            marginBottom: 28,
          }}
        >
          {sent
            ? "Check your email for a reset link"
            : "Enter your email to receive a reset link"}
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

        {sent ? (
          <div
            style={{
              background: `${colors.accent}18`,
              border: `1px solid ${colors.accent}44`,
              borderRadius: 8,
              padding: "10px 14px",
              marginBottom: 16,
              color: colors.accent,
              fontSize: 14,
              textAlign: "center",
            }}
          >
            If an account exists with that email, you'll receive a password
            reset link shortly.
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <label
              htmlFor="forgot-email"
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
              id="forgot-email"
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
              {loading ? "Sending..." : "Send reset link"}
            </button>
          </form>
        )}

        <p
          style={{
            textAlign: "center",
            marginTop: 20,
            fontSize: 14,
            color: colors.textSecondary,
          }}
        >
          Back to{" "}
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
