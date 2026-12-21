import { useCallback, useEffect, useState } from "react";
import { KeyRound, Link2, Trash2 } from "@/components/ui/icons";
import { Button, IconButton, Panel, SectionHeading, useDialog } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import {
  canDisconnect,
  LINK_CALLBACK_PATH,
  LINK_ERROR_PATH,
  METHOD_LABEL,
  methodsFromAccounts,
  unlinkErrorMessage,
  type LinkResult,
  type SignInMethod,
} from "@/lib/signInMethods";

export function SignInMethods({ linkResult }: Readonly<{ linkResult: LinkResult | null }>) {
  const dialog = useDialog();
  const [methods, setMethods] = useState<SignInMethod[] | undefined>(undefined);
  const [error, setError] = useState("");
  const [connecting, setConnecting] = useState(false);

  const load = useCallback(async () => {
    const { data, error: listError } = await authClient.listAccounts();
    if (listError || !data) {
      setError("Mentat could not load your sign-in methods. Reload the page.");
      return;
    }
    setMethods(methodsFromAccounts(data));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleConnect = async () => {
    setError("");
    setConnecting(true);
    const { error: linkError } = await authClient.linkSocial({
      provider: "google",
      callbackURL: LINK_CALLBACK_PATH,
      errorCallbackURL: LINK_ERROR_PATH,
    });
    if (linkError) {
      setError("Mentat could not start the Google connection. Try again.");
      setConnecting(false);
    }
  };

  const handleDisconnect = async (method: SignInMethod) => {
    const ok = await dialog.confirm({
      title: `Remove ${METHOD_LABEL[method.kind]}?`,
      message: "You can no longer sign in with this method.",
      confirmLabel: "Remove",
      danger: true,
    });
    if (!ok) return;
    setError("");
    const { error: unlinkError } = await authClient.unlinkAccount({ accountId: method.accountId });
    if (unlinkError) {
      setError(unlinkErrorMessage(unlinkError.code));
      return;
    }
    await load();
  };

  return (
    <SignInMethodsView
      methods={methods}
      linkResult={linkResult}
      error={error}
      connecting={connecting}
      onConnect={handleConnect}
      onDisconnect={handleDisconnect}
    />
  );
}

export function SignInMethodsView({
  methods,
  linkResult,
  error,
  connecting,
  onConnect,
  onDisconnect,
}: Readonly<{
  methods: SignInMethod[] | undefined;
  linkResult: LinkResult | null;
  error: string;
  connecting: boolean;
  onConnect: () => void;
  onDisconnect: (method: SignInMethod) => void;
}>) {
  const hasGoogle = methods?.some((method) => method.kind === "google") ?? true;
  const removable = methods ? canDisconnect(methods) : false;

  return (
    <Panel>
      <SectionHeading>Sign-in methods</SectionHeading>
      <p className="profile-note">The ways that you can open this account.</p>
      {linkResult && (
        <p className={linkResult.ok ? "profile-success" : "profile-error"} role={linkResult.ok ? "status" : "alert"}>
          {linkResult.message}
        </p>
      )}
      {error && (
        <p className="profile-error" role="alert">
          {error}
        </p>
      )}
      {methods && (
        <ul className="profile-list">
          {methods.map((method) => (
            <li key={method.accountId} className="profile-row">
              {method.kind === "google" ? <Link2 size={18} aria-hidden /> : <KeyRound size={18} aria-hidden />}
              <div className="profile-row-main">
                <div className="profile-row-title">{METHOD_LABEL[method.kind]}</div>
              </div>
              {removable && (
                <IconButton
                  icon={Trash2}
                  tone="danger"
                  label={`Remove ${METHOD_LABEL[method.kind]}`}
                  onClick={() => onDisconnect(method)}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      {!hasGoogle && (
        <div className="profile-actions">
          <Button variant="secondary" icon={Link2} loading={connecting} onClick={onConnect}>
            Connect Google
          </Button>
        </div>
      )}
    </Panel>
  );
}
