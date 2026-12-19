import type { ErrorComponentProps } from "@tanstack/react-router";
import { Button } from "@/components/ui";

const DETAIL_LIMIT = 200;

export function RouteError({
  error,
  reset,
  showDetail = false,
}: Readonly<ErrorComponentProps & { showDetail?: boolean }>) {
  console.error("Route error", error);
  const detail = showDetail && error instanceof Error ? error.message.slice(0, DETAIL_LIMIT) : "";
  return (
    <div className="auth-page">
      <div className="fault ch">
        <div className="fault-hazard" aria-hidden="true" />
        <div className="fault-body">
          <div className="fault-code">
            <span className="n" aria-hidden="true">
              !
            </span>
            <span className="ui-label">Error</span>
          </div>
          <div role="alert">
            <h1>Something went wrong</h1>
            <p>An error stopped this screen. Try again, or reload the app.</p>
          </div>
          {detail && <p className="detail">Reference: {detail}</p>}
          <div className="fault-actions">
            <Button size="lg" fullWidth onClick={reset}>
              Try again
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
