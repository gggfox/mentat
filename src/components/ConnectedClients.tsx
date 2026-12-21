import { useMutation, useQuery } from "convex/react";
import { PlugZap, Trash2 } from "@/components/ui/icons";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import type { ConnectedClient } from "../../convex/oauth/consent";
import { IconButton, Panel, SectionHeading, useDialog } from "@/components/ui";

const DATE = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });

export function ConnectedClients() {
  const clients = useQuery(api.oauth.consent.listGrants);
  const revoke = useMutation(api.oauth.consent.revokeGrant);
  const dialog = useDialog();

  const handleRevoke = async (grantId: Id<"oauthGrants">, clientName: string) => {
    const ok = await dialog.confirm({
      title: `Revoke "${clientName}"?`,
      message: "The client stops working at once.",
      confirmLabel: "Revoke",
      danger: true,
    });
    if (!ok) return;
    await revoke({ grantId });
  };

  return <ConnectedClientsView clients={clients} onRevoke={handleRevoke} />;
}

export function ConnectedClientsView({
  clients,
  onRevoke,
}: Readonly<{
  clients: ConnectedClient[] | undefined;
  onRevoke: (grantId: Id<"oauthGrants">, clientName: string) => void;
}>) {
  return (
    <Panel>
      <SectionHeading>Connected clients</SectionHeading>
      <p className="profile-note">Clients that you approved with OAuth, for example the claude.ai connector.</p>
      {clients && clients.length === 0 && <p className="profile-note">No connected clients.</p>}
      {clients && clients.length > 0 && (
        <ul className="profile-list" style={{ marginTop: 0 }}>
          {clients.map((client) => (
            <li key={client._id} className="profile-row">
              <PlugZap size={18} aria-hidden />
              <div className="profile-row-main">
                <div className="profile-row-title">{client.clientName}</div>
                <div className="profile-row-meta">
                  {client.redirectHosts.join(", ") || "no redirect"}
                  {client.loopback ? " (this computer)" : ""} · connected {DATE.format(client._creationTime)} ·{" "}
                  {client.lastUsedAt ? `last used ${DATE.format(client.lastUsedAt)}` : "never used"}
                </div>
              </div>
              <IconButton
                icon={Trash2}
                tone="danger"
                label={`Revoke ${client.clientName}`}
                onClick={() => onRevoke(client._id, client.clientName)}
              />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
