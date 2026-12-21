export type SignInMethodKind = "password" | "google";

export type SignInMethod = { kind: SignInMethodKind; accountId: string };

export type LinkResult = { ok: boolean; message: string };

const PROVIDER_KIND: Record<string, SignInMethodKind> = { credential: "password", google: "google" };

export const METHOD_LABEL: Record<SignInMethodKind, string> = { password: "Email and password", google: "Google" };

export const LINK_CALLBACK_PATH = "/profile?link=google";
export const LINK_ERROR_PATH = "/profile?link=failed";

const LINK_ERRORS: Record<string, string> = {
  email_does_not_match:
    "That Google account has a different email. Choose the Google account with the same email as this account.",
  "email_doesn't_match":
    "That Google account has a different email. Choose the Google account with the same email as this account.",
  account_already_linked_to_different_user:
    "That Google account already belongs to another Mentat account. Sign in with Google to open that account.",
  unable_to_link_account:
    "Google did not confirm the email of that account, or the session ended. Sign in and try again.",
};

const SIGN_IN_ERRORS: Record<string, string> = {
  account_not_linked:
    "An account with this email exists, but Google is not connected to it. Sign in with your email and password, then connect Google in the Profile tab.",
};

export function methodsFromAccounts(accounts: ReadonlyArray<{ id: string; providerId: string }>): SignInMethod[] {
  const methods: SignInMethod[] = [];
  for (const account of accounts) {
    const kind = PROVIDER_KIND[account.providerId];
    if (kind) methods.push({ kind, accountId: account.id });
  }
  return methods;
}

export function canDisconnect(methods: ReadonlyArray<SignInMethod>): boolean {
  return methods.length > 1;
}

export function linkResultFromSearch(search: { link?: string; error?: string }): LinkResult | null {
  if (search.link === "google" && !search.error)
    return { ok: true, message: "Google is connected. You can now sign in with Google." };
  if (search.link !== "failed" && !search.error) return null;
  const known = search.error ? LINK_ERRORS[search.error] : undefined;
  return { ok: false, message: known ?? "Mentat could not connect Google. Try again." };
}

export function signInErrorMessage(code: string | undefined): string {
  if (!code) return "";
  return SIGN_IN_ERRORS[code] ?? "Google sign-in failed. Try again, or sign in with your email and password.";
}

export function unlinkErrorMessage(code: string | undefined): string {
  if (code === "FAILED_TO_UNLINK_LAST_ACCOUNT") return "You cannot remove your last sign-in method.";
  if (code === "SESSION_NOT_FRESH") return "For your safety, sign out and sign in again, then remove the method.";
  return "Mentat could not remove the method. Try again.";
}
