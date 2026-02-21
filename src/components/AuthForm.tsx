import { useForm } from "@tanstack/react-form";
import { Link } from "@tanstack/react-router";

type AuthFormMode = "sign-in" | "sign-up";

interface AuthFormValues {
  name?: string;
  email: string;
  password: string;
}

interface AuthFormProps {
  mode: AuthFormMode;
  onSubmit: (values: AuthFormValues) => Promise<void>;
  loading: boolean;
}

const labels: Record<AuthFormMode, { submit: string; submitting: string }> = {
  "sign-in": { submit: "Sign in", submitting: "Signing in..." },
  "sign-up": { submit: "Sign up", submitting: "Creating account..." },
};

export function AuthForm({ mode, onSubmit, loading }: Readonly<AuthFormProps>) {
  const passwordBottomMargin = mode === "sign-in" ? 8 : 24;

  const form = useForm({
    defaultValues: {
      name: "",
      email: "",
      password: "",
    },
    onSubmit: async ({ value }) => {
      await onSubmit(
        mode === "sign-up"
          ? value
          : { email: value.email, password: value.password },
      );
    },
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
        form.handleSubmit();
      }}
    >
      {mode === "sign-up" && (
        <form.Field
          name="name"
          validators={{
            onBlur: ({ value }) => {
              if (value.length === 0) return "Name is required";
              return undefined;
            },
          }}
        >
          {(field) => (
            <>
              <label htmlFor="auth-name" className="auth-label">
                Name
              </label>
              <input
                id="auth-name"
                type="text"
                className="input"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
                required
                style={{ marginBottom: field.state.meta.errors.length ? 4 : 16 }}
              />
              {field.state.meta.errors.length > 0 && (
                <p className="auth-error" style={{ marginBottom: 8, fontSize: 13 }}>
                  {field.state.meta.errors.join(", ")}
                </p>
              )}
            </>
          )}
        </form.Field>
      )}

      <form.Field
        name="email"
        validators={{
          onBlur: ({ value }) => {
            if (value.length === 0) return "Email is required";
            if (!/\S+@\S+\.\S+/.test(value)) return "Invalid email address";
            return undefined;
          },
        }}
      >
        {(field) => (
          <>
            <label htmlFor="auth-email" className="auth-label">
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              className="input"
              value={field.state.value}
              onBlur={field.handleBlur}
              onChange={(e) => field.handleChange(e.target.value)}
              required
              style={{ marginBottom: field.state.meta.errors.length ? 4 : 16 }}
            />
            {field.state.meta.errors.length > 0 && (
              <p className="auth-error" style={{ marginBottom: 8, fontSize: 13 }}>
                {field.state.meta.errors.join(", ")}
              </p>
            )}
          </>
        )}
      </form.Field>

      <form.Field
        name="password"
        validators={{
          onBlur: ({ value }) => {
            if (value.length === 0) return "Password is required";
            if (mode === "sign-up" && value.length < 8)
              return "Password must be at least 8 characters";
            return undefined;
          },
        }}
      >
        {(field) => (
          <>
            <label htmlFor="auth-password" className="auth-label">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              className="input"
              value={field.state.value}
              onBlur={field.handleBlur}
              onChange={(e) => field.handleChange(e.target.value)}
              required
              minLength={mode === "sign-up" ? 8 : undefined}
              style={{
                marginBottom: field.state.meta.errors.length
                  ? 4
                  : passwordBottomMargin,
              }}
            />
            {field.state.meta.errors.length > 0 && (
              <p className="auth-error" style={{ marginBottom: 4, fontSize: 13 }}>
                {field.state.meta.errors.join(", ")}
              </p>
            )}
          </>
        )}
      </form.Field>

      {mode === "sign-in" && (
        <div style={{ textAlign: "right", marginBottom: 16 }}>
          <Link to="/forgot-password" className="auth-footer">
            <span style={{ fontSize: 13, fontWeight: 500 }}>
              Forgot password?
            </span>
          </Link>
        </div>
      )}

      <form.Subscribe selector={(state) => state.canSubmit}>
        {(canSubmit) => (
          <button
            type="submit"
            disabled={loading || !canSubmit}
            className="auth-submit"
          >
            {loading ? labels[mode].submitting : labels[mode].submit}
          </button>
        )}
      </form.Subscribe>
    </form>
  );
}
