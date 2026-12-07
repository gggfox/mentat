import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { Button, Input } from "@/components/ui";

export const Route = createFileRoute("/reset-password")({
  component: ResetPasswordPage,
  validateSearch: (search: Record<string, unknown>) => ({
    token: (search.token as string) ?? "",
    error: (search.error as string) ?? "",
  }),
});

function SuccessMessage() {
  return (
    <div className="auth-success">
      You can now sign in with your new password.
    </div>
  );
}

function InvalidTokenMessage() {
  return (
    <div className="auth-error" style={{ textAlign: "center" }}>
      No valid reset token found. Please request a new reset link.
    </div>
  );
}

function ResetPasswordPage() {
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
    if (success) return <SuccessMessage />;
    if (!hasValidToken) return <InvalidTokenMessage />;

    return (
      <form onSubmit={handleSubmit}>
        <label htmlFor="new-password" className="auth-label">
          New password
        </label>
        <Input
          id="new-password"
          type="password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          required
          minLength={8}
          fieldStyle={{ marginBottom: 16 }}
        />

        <label htmlFor="confirm-password" className="auth-label">
          Confirm password
        </label>
        <Input
          id="confirm-password"
          type="password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          required
          minLength={8}
          fieldStyle={{ marginBottom: 24 }}
        />

        <Button type="submit" size="lg" fullWidth disabled={loading}>
          {loading ? "Resetting..." : "Reset password"}
        </Button>
      </form>
    );
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <h1 className="auth-title">
          {success ? "Password reset" : "Set new password"}
        </h1>
        <p className="auth-subtitle">
          {success
            ? "Your password has been updated. Redirecting..."
            : "Enter your new password below"}
        </p>

        {error && <div className="auth-error" role="alert">{error}</div>}

        {renderBody()}

        <p className="auth-footer">
          Back to{" "}
          <Link to="/sign-in">Sign in</Link>
        </p>
      </div>
    </div>
  );
}
