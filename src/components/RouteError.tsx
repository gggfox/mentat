import type { ErrorComponentProps } from "@tanstack/react-router";

export function RouteError({ error, reset }: Readonly<ErrorComponentProps>) {
  console.error("Route error", error);
  return (
    <div
      role="alert"
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 12,
        minHeight: "100vh",
        padding: 24,
        textAlign: "center",
        background: "var(--color-background, #f5f5f5)",
        color: "var(--color-text, #333333)",
      }}
    >
      <h1 style={{ fontSize: 22, fontWeight: 700 }}>Something went wrong</h1>
      <p style={{ color: "var(--color-text-secondary, #666666)" }}>
        An error stopped this screen. Try again, or reload the app.
      </p>
      <button
        type="button"
        onClick={reset}
        style={{
          padding: "10px 24px",
          borderRadius: 10,
          background: "var(--color-accent, #4169e1)",
          color: "var(--color-icon-on-accent, #ffffff)",
          fontWeight: 600,
        }}
      >
        Try again
      </button>
    </div>
  );
}
