import { Check, AlertTriangle, X } from "@/components/ui/icons";
import { Button } from "@/components/ui";

export type Decision = "approve" | "deny";

export function ConsentView({
  details,
  busy,
  error,
  onDecide,
}: Readonly<{
  details: { clientName: string; redirectHost: string; loopback: boolean };
  busy: Decision | null;
  error: string | null;
  onDecide: (choice: Decision) => void;
}>) {
  return (
    <>
      <p className="auth-subtitle">
        A client asks for access to your Library and Facts through the MCP server. It acts as you until you revoke it on
        the Profile tab.
      </p>
      <dl className="consent-details">
        <dt>Client name (the client gives this name)</dt>
        <dd>{details.clientName}</dd>
        <dt>Mentat sends the sign-in code to</dt>
        <dd>
          <strong>{details.redirectHost}</strong>
        </dd>
      </dl>
      {details.loopback && (
        <div className="auth-error" role="alert">
          <AlertTriangle size={16} aria-hidden="true" /> The code goes to a program on this computer, not to a website.
          Any local program can claim this name. Approve only if you started this connection in Claude Code on this
          computer just now.
        </div>
      )}
      {error && (
        <p className="auth-error" role="alert">
          {error}
        </p>
      )}
      <div className="consent-actions">
        <Button
          variant="secondary"
          icon={X}
          loading={busy === "deny"}
          disabled={busy !== null}
          onClick={() => onDecide("deny")}
        >
          Deny
        </Button>
        <Button icon={Check} loading={busy === "approve"} disabled={busy !== null} onClick={() => onDecide("approve")}>
          Approve
        </Button>
      </div>
    </>
  );
}
