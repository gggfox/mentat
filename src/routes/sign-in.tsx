import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { GoogleOAuthButton } from "@/components/GoogleOAuthButton";
import { AuthForm } from "@/components/AuthForm";
import { safeRedirectPath } from "@/lib/safeRedirect";
import { signInErrorMessage } from "@/lib/signInMethods";

export const Route = createFileRoute("/sign-in")({
  validateSearch: (search: Record<string, unknown>): { redirect?: string; error?: string } => ({
    ...(typeof search["redirect"] === "string" ? { redirect: search["redirect"] } : {}),
    ...(typeof search["error"] === "string" ? { error: search["error"] } : {}),
  }),
  component: SignInPage,
});

function SignInPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const target = safeRedirectPath(search.redirect);
  const { data: session, isPending } = authClient.useSession();
  const [error, setError] = useState(() => signInErrorMessage(search.error));
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isPending && session) {
      void navigate({ href: target });
    }
  }, [isPending, session, navigate, target]);

  const handleSignIn = async (values: { email: string; password: string }) => {
    setError("");
    setLoading(true);

    await authClient.signIn.email(
      { email: values.email, password: values.password },
      {
        onSuccess: () => {
          void navigate({ href: target });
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
      <div className="auth-card ch">
        <h1 className="auth-title">Welcome back</h1>
        <p className="auth-subtitle">Sign in to your account</p>

        {error && (
          <div className="auth-error" role="alert">
            {error}
          </div>
        )}

        <GoogleOAuthButton callbackURL={target} />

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
