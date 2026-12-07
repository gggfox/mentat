import { useState, type FormEvent } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { Copy, KeyRound, Plus, Trash2 } from "lucide-react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { useTheme } from "@/context/ThemeContext";
import { Button, IconButton, Input } from "@/components/ui";

const DATE = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });

export function AccessTokens() {
  const { colors } = useTheme();
  const tokens = useQuery(api.accessTokens.list);
  const create = useAction(api.accessTokens.create);
  const revoke = useMutation(api.accessTokens.revoke);
  const [name, setName] = useState("");
  const [newToken, setNewToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setCreating(true);
    try {
      const result = await create({ name });
      setNewToken(result.token);
      setName("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (id: Id<"accessTokens">, tokenName: string) => {
    if (!confirm(`Revoke "${tokenName}"? Clients that use it stop working.`)) {
      return;
    }
    await revoke({ id });
  };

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
        Access tokens
      </p>
      <p style={{ ...muted, marginBottom: 12 }}>
        A token lets Claude search and fill your Library through the MCP
        server.
      </p>

      <form onSubmit={handleCreate} style={{ display: "flex", gap: 8 }}>
        <Input
          aria-label="Token name"
          placeholder="Name, for example Claude Code on my laptop"
          value={name}
          maxLength={100}
          onChange={(event) => setName(event.target.value)}
          fieldStyle={{ flex: 1 }}
        />
        <Button
          type="submit"
          icon={Plus}
          loading={creating}
          disabled={!name.trim()}
        >
          Create
        </Button>
      </form>
      {error && (
        <p role="alert" style={{ ...muted, color: "var(--color-error)", marginTop: 8 }}>
          {error}
        </p>
      )}

      {newToken && (
        <div
          role="status"
          style={{
            marginTop: 12,
            padding: 12,
            borderRadius: 10,
            border: `1px solid ${colors.accent}`,
            background: colors.card,
          }}
        >
          <p style={{ ...muted, color: colors.text, marginBottom: 8 }}>
            Copy the token now. The app does not show it again.
          </p>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <Input
              aria-label="New token"
              readOnly
              value={newToken}
              onFocus={(event) => event.target.select()}
              fieldStyle={{ flex: 1 }}
              style={{ fontFamily: "monospace" }}
            />
            <IconButton
              icon={Copy}
              label="Copy the token"
              onClick={() => navigator.clipboard.writeText(newToken)}
            />
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setNewToken(null)}
            style={{ marginTop: 8 }}
          >
            Done
          </Button>
        </div>
      )}

      {tokens && tokens.length > 0 && (
        <ul style={{ listStyle: "none", padding: 0, margin: "16px 0 0" }}>
          {tokens.map((token) => (
            <li
              key={token._id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "10px 0",
                borderTop: `1px solid ${colors.border}`,
              }}
            >
              <KeyRound size={18} color={colors.textSecondary} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ color: colors.text, fontWeight: 600 }}>
                  {token.name}
                </div>
                <div style={muted}>
                  <code>{token.prefix}…</code> · created{" "}
                  {DATE.format(token._creationTime)} ·{" "}
                  {token.lastUsedAt
                    ? `last used ${DATE.format(token.lastUsedAt)}`
                    : "never used"}
                </div>
              </div>
              <IconButton
                icon={Trash2}
                tone="danger"
                label={`Revoke ${token.name}`}
                onClick={() => handleRevoke(token._id, token.name)}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
