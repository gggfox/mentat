import { useState, type FormEvent } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { Copy, KeyRound, Plus, Trash2 } from "@/components/ui/icons";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { Button, IconButton, Input, InputGroup, Panel, SectionHeading, useDialog } from "@/components/ui";

const DATE = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });

export function AccessTokens() {
  const tokens = useQuery(api.accessTokens.list);
  const create = useAction(api.accessTokens.create);
  const revoke = useMutation(api.accessTokens.revoke);
  const [name, setName] = useState("");
  const [newToken, setNewToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const dialog = useDialog();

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
    const ok = await dialog.confirm({
      title: `Revoke "${tokenName}"?`,
      message: "Clients that use this token stop working at once.",
      confirmLabel: "Revoke",
      danger: true,
    });
    if (!ok) return;
    await revoke({ id });
  };

  return (
    <Panel>
      <SectionHeading>Access tokens</SectionHeading>
      <p className="profile-note">A token lets Claude search and fill your Library through the MCP server.</p>

      <form onSubmit={handleCreate}>
        <InputGroup>
          <Input
            aria-label="Token name"
            placeholder="Name, for example Claude Code on my laptop"
            value={name}
            maxLength={100}
            onChange={(event) => setName(event.target.value)}
          />
          <Button type="submit" icon={Plus} loading={creating} disabled={!name.trim()}>
            Create
          </Button>
        </InputGroup>
      </form>
      {error && (
        <p role="alert" className="profile-error">
          {error}
        </p>
      )}

      {newToken && (
        <div role="status" className="profile-secret">
          <p>Copy the token now. The app does not show it again.</p>
          <InputGroup>
            <Input aria-label="New token" readOnly value={newToken} onFocus={(event) => event.target.select()} />
            <IconButton icon={Copy} label="Copy the token" onClick={() => navigator.clipboard.writeText(newToken)} />
          </InputGroup>
          <Button variant="ghost" size="sm" onClick={() => setNewToken(null)} style={{ marginTop: 8 }}>
            Done
          </Button>
        </div>
      )}

      {tokens && tokens.length > 0 && (
        <ul className="profile-list">
          {tokens.map((token) => (
            <li key={token._id} className="profile-row">
              <KeyRound size={18} aria-hidden />
              <div className="profile-row-main">
                <div className="profile-row-title">{token.name}</div>
                <div className="profile-row-meta">
                  <code>{token.prefix}…</code> · created {DATE.format(token._creationTime)} ·{" "}
                  {token.lastUsedAt ? `last used ${DATE.format(token.lastUsedAt)}` : "never used"}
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
    </Panel>
  );
}
