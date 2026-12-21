import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useAction, useMutation, useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { Loader2 } from "@/components/ui/icons";
import { api } from "../../../convex/_generated/api";
import { authClient } from "@/lib/auth-client";
import { consentPath } from "@/lib/safeRedirect";
import { Role, useRole } from "@/hooks/useRole";
import { ConsentView, type Decision } from "@/components/ConsentView";

export const Route = createFileRoute("/oauth/consent")({
  validateSearch: (search: Record<string, unknown>) => ({
    request: typeof search["request"] === "string" ? search["request"] : "",
  }),
  component: ConsentPage,
});

function ConsentPage() {
  const { request } = Route.useSearch();
  const navigate = useNavigate();
  const { data: session, isPending } = authClient.useSession();
  const role = useRole();

  useEffect(() => {
    if (!isPending && !session) {
      void navigate({ to: "/sign-in", search: { redirect: consentPath(request) } });
    }
  }, [isPending, session, navigate, request]);

  let body: React.ReactNode;
  if (isPending || !session || role === undefined) {
    body = <Loading />;
  } else if (role !== Role.Admin) {
    body = (
      <p className="auth-error" role="alert">
        Only the admin can connect a client to Mentat. Sign in with the admin account.
      </p>
    );
  } else {
    body = <ConsentRequest requestId={request} />;
  }

  return (
    <div className="auth-page">
      <div className="auth-card ch">
        <h1 className="auth-title">Connect a client</h1>
        {body}
      </div>
    </div>
  );
}

function Loading() {
  return (
    <div className="auth-loading">
      <Loader2 size={28} className="spin" role="status" aria-label="Loading" />
    </div>
  );
}

function ConsentRequest({ requestId }: Readonly<{ requestId: string }>) {
  const details = useQuery(api.oauth.consent.getRequest, { requestId });
  const approve = useAction(api.oauth.consent.approve);
  const deny = useMutation(api.oauth.consent.deny);
  const [busy, setBusy] = useState<Decision | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (details === undefined || (details === null && busy !== null)) {
    return <Loading />;
  }
  if (details === null) {
    return (
      <p className="auth-error" role="alert">
        This sign-in request is not valid or has expired. Start the connection again in your client.
      </p>
    );
  }

  const decide = async (choice: Decision) => {
    setError(null);
    setBusy(choice);
    try {
      const id = details.requestId;
      const url = choice === "approve" ? await approve({ requestId: id }) : await deny({ requestId: id });
      window.location.assign(url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setBusy(null);
    }
  };

  return <ConsentView details={details} busy={busy} error={error} onDecide={decide} />;
}
