import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

export const Route = createFileRoute("/forgot-password")({
  component: ForgotPasswordPage,
});

function ForgotPasswordPage() {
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
    <div className="auth-page">
      <div className="auth-card">
        <h1 className="auth-title">Reset password</h1>
        <p className="auth-subtitle">
          {sent
            ? "Check your email for a reset link"
            : "Enter your email to receive a reset link"}
        </p>

        {error && <div className="auth-error">{error}</div>}

        {sent ? (
          <div className="auth-success">
            If an account exists with that email, you'll receive a password
            reset link shortly.
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <label htmlFor="forgot-email" className="auth-label">
              Email
            </label>
            <input
              id="forgot-email"
              type="email"
              className="input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              style={{ marginBottom: 24 }}
            />

            <button type="submit" disabled={loading} className="auth-submit">
              {loading ? "Sending..." : "Send reset link"}
            </button>
          </form>
        )}

        <p className="auth-footer">
          Back to{" "}
          <Link to="/sign-in">Sign in</Link>
        </p>
      </div>
    </div>
  );
}
