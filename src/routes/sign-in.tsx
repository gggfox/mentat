import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { GoogleOAuthButton } from "@/components/GoogleOAuthButton";
import { AuthForm } from "@/components/AuthForm";

export const Route = createFileRoute("/sign-in")({
  component: SignInPage,
});

function SignInPage() {
  const navigate = useNavigate();
  const { data: session, isPending } = authClient.useSession();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isPending && session) {
      void navigate({ to: "/" });
    }
  }, [isPending, session, navigate]);

  const handleSignIn = async (values: { email: string; password: string }) => {
    setError("");
    setLoading(true);

    await authClient.signIn.email(
      { email: values.email, password: values.password },
      {
        onSuccess: () => {
          void navigate({ to: "/" });
        },
        onError: (ctx) => {
          setError(ctx.error.message ?? "Sign in failed");
          setLoading(false);
        },
      },
    );
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <h1 className="auth-title">Welcome back</h1>
        <p className="auth-subtitle">Sign in to your account</p>

        {error && (
          <div className="auth-error" role="alert">
            {error}
          </div>
        )}

        <GoogleOAuthButton />

        <div className="auth-divider">
          <span>or</span>
        </div>

        <AuthForm mode="sign-in" onSubmit={handleSignIn} loading={loading} />

        <p className="auth-footer">
          Don't have an account? <Link to="/sign-up">Sign up</Link>
        </p>
      </div>
    </div>
  );
}
