import { useEffect, useState } from "react";
import type { ErrorComponentProps } from "@tanstack/react-router";
import { Button } from "@/components/ui";
import { isStaleChunkError, reloadOnceForStaleChunk } from "@/lib/staleChunk";
import { captureClientError } from "@/lib/analytics/client";
import { clientErrorReport, errorReference } from "@/lib/errorReference";
import { reportClientError } from "@/lib/reportClientError";
import { hasCachedAdminRole } from "@/lib/roleCache";

const DETAIL_LIMIT = 200;

function reloadPage() {
  window.location.reload();
}

export function RouteError({
  error,
  reset,
  showDetail = false,
}: Readonly<ErrorComponentProps & { showDetail?: boolean }>) {
  console.error("Route error", error);
  const stale = isStaleChunkError(error);
  const [admin, setAdmin] = useState(false);
  const reference = errorReference(error);
  const detail = (showDetail || admin) && error instanceof Error ? error.message.slice(0, DETAIL_LIMIT) : "";

  useEffect(() => {
    setAdmin(hasCachedAdminRole(window.localStorage));
  }, []);

  useEffect(() => {
    if (!stale) {
      captureClientError(error);
      void reportClientError({ data: clientErrorReport(error, window.location.pathname) }).catch(() => undefined);
    }
    reloadOnceForStaleChunk(error, { storage: window.sessionStorage, reload: reloadPage });
  }, [error, stale]);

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
            {stale ? (
              <>
                <h1>A new version of the app is available</h1>
                <p>Reload the app to open this screen.</p>
              </>
            ) : (
              <>
                <h1>Something went wrong</h1>
                <p>An error stopped this screen. Try again, or reload the app.</p>
              </>
            )}
          </div>
          {!stale && <p className="detail">Reference: {reference}</p>}
          {detail && <p className="detail">{detail}</p>}
          <div className="fault-actions">
            {stale ? (
              <Button size="lg" fullWidth onClick={reloadPage}>
                Reload
              </Button>
            ) : (
              <Button size="lg" fullWidth onClick={reset}>
                Try again
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
