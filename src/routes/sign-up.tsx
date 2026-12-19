import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { GoogleOAuthButton } from "@/components/GoogleOAuthButton";
import { AuthForm } from "@/components/AuthForm";

export const Route = createFileRoute("/sign-up")({
  component: SignUpPage,
});

function SignUpPage() {
  const navigate = useNavigate();
  const { data: session, isPending } = authClient.useSession();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isPending && session) {
      void navigate({ to: "/" });
    }
  }, [isPending, session, navigate]);

  const handleSignUp = async (values: { name?: string; email: string; password: string }) => {
    setError("");
    setLoading(true);

    await authClient.signUp.email(
      { name: values.name ?? "", email: values.email, password: values.password },
      {
        onSuccess: () => {
          void navigate({ to: "/" });
        },
        onError: (ctx) => {
          setError(ctx.error.message ?? "Sign up failed");
          setLoading(false);
        },
      },
    );
  };

  return (
    <div className="auth-page">
      <div className="auth-card ch">
        <h1 className="auth-title">Create account</h1>
        <p className="auth-subtitle">Sign up to get started</p>

        {error && (
          <div className="auth-error" role="alert">
            {error}
          </div>
        )}

        <GoogleOAuthButton />

        <div className="auth-divider">
          <span>or</span>
        </div>

        <AuthForm mode="sign-up" onSubmit={handleSignUp} loading={loading} />

        <p className="auth-footer">
          Already have an account? <Link to="/sign-in">Sign in</Link>
        </p>
      </div>
    </div>
  );
}
