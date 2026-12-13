import { useMutation, useQuery } from "convex/react";
import { PlugZap, Trash2 } from "lucide-react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import type { ConnectedClient } from "../../convex/oauth/consent";
import { useTheme } from "@/context/ThemeContext";
import { IconButton } from "@/components/ui";

const DATE = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });

export function ConnectedClients() {
  const clients = useQuery(api.oauth.consent.listGrants);
  const revoke = useMutation(api.oauth.consent.revokeGrant);

  const handleRevoke = async (grantId: Id<"oauthGrants">, clientName: string) => {
    if (!confirm(`Revoke "${clientName}"? The client stops working at once.`)) return;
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
  const { colors } = useTheme();
  const muted = { fontSize: 13, color: colors.textSecondary } as const;

  return (
    <section style={{ marginTop: 40, width: "100%", maxWidth: 520 }}>
      <p
        style={{
          fontSize: 14,
          fontWeight: 600,
          color: colors.textSecondary,
          textTransform: "uppercase",
          letterSpacing: 1,
          marginBottom: 12,
          textAlign: "center",
        }}
      >
        Connected clients
      </p>
      <p style={{ ...muted, marginBottom: 12 }}>
        Clients that you approved with OAuth, for example the claude.ai connector.
      </p>
      {clients && clients.length === 0 && <p style={muted}>No connected clients.</p>}
      {clients && clients.length > 0 && (
        <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {clients.map((client) => (
            <li
              key={client._id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "10px 0",
                borderTop: `1px solid ${colors.border}`,
              }}
            >
              <PlugZap size={18} color={colors.textSecondary} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ color: colors.text, fontWeight: 600, overflowWrap: "anywhere" }}>{client.clientName}</div>
                <div style={muted}>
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
    </section>
  );
}
