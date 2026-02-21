import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { useTheme } from "@/context/ThemeContext";

export const Route = createFileRoute("/reset-password")({
  component: ResetPasswordPage,
  validateSearch: (search: Record<string, unknown>) => ({
    token: (search.token as string) ?? "",
    error: (search.error as string) ?? "",
  }),
});

function SuccessMessage({ accentColor }: Readonly<{ accentColor: string }>) {
  return (
    <div
      style={{
        background: `${accentColor}18`,
        border: `1px solid ${accentColor}44`,
        borderRadius: 8,
        padding: "10px 14px",
        marginBottom: 16,
        color: accentColor,
        fontSize: 14,
        textAlign: "center",
      }}
    >
      You can now sign in with your new password.
    </div>
  );
}

function InvalidTokenMessage() {
  return (
    <div
      style={{
        background: "#ff4d4f18",
        border: "1px solid #ff4d4f44",
        borderRadius: 8,
        padding: "10px 14px",
        marginBottom: 16,
        color: "#ff4d4f",
        fontSize: 14,
        textAlign: "center",
      }}
    >
      No valid reset token found. Please request a new reset link.
    </div>
  );
}

function ResetPasswordPage() {
  const { colors } = useTheme();
  const navigate = useNavigate();
  const { token, error: urlError } = Route.useSearch();
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState(
    urlError === "INVALID_TOKEN" ? "This reset link is invalid or has expired." : "",
  );
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (newPassword !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }

    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters");
      return;
    }

    setLoading(true);

    const { error } = await authClient.resetPassword({
      newPassword,
      token,
    });

    if (error) {
      setError(error.message ?? "Failed to reset password");
      setLoading(false);
    } else {
      setSuccess(true);
      setLoading(false);
      setTimeout(() => navigate({ to: "/sign-in" }), 2000);
    }
  };

  const hasValidToken = token && !urlError;

  const renderBody = () => {
    if (success) return <SuccessMessage accentColor={colors.accent} />;
    if (!hasValidToken) return <InvalidTokenMessage />;

    return (
      <form onSubmit={handleSubmit}>
        <label
          htmlFor="new-password"
          style={{
            display: "block",
            fontSize: 13,
            fontWeight: 600,
            color: colors.textSecondary,
            marginBottom: 6,
          }}
        >
          New password
        </label>
        <input
          id="new-password"
          type="password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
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
            marginBottom: 16,
            outline: "none",
            boxSizing: "border-box",
          }}
        />

        <label
          htmlFor="confirm-password"
          style={{
            display: "block",
            fontSize: 13,
            fontWeight: 600,
            color: colors.textSecondary,
            marginBottom: 6,
          }}
        >
          Confirm password
        </label>
        <input
          id="confirm-password"
          type="password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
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
          {loading ? "Resetting..." : "Reset password"}
        </button>
      </form>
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
          {success ? "Password reset" : "Set new password"}
        </h1>
        <p
          style={{
            fontSize: 15,
            color: colors.textSecondary,
            textAlign: "center",
            marginBottom: 28,
          }}
        >
          {success
            ? "Your password has been updated. Redirecting..."
            : "Enter your new password below"}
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

        {renderBody()}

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
