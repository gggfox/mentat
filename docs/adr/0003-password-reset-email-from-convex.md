---
status: accepted
---

# Password reset email from Convex with Resend

Better Auth runs inside Convex (`convex/auth.ts`). Convex sends the password reset email through the Resend API. This ADR keeps three rules from the first password reset work. They were in `FIXES.md` before.

```mermaid
sequenceDiagram
  participant U as forgot-password.tsx
  participant A as Better Auth (Convex)
  participant R as Resend
  U->>A: authClient.requestPasswordReset()
  A->>R: await resend.emails.send()
  R-->>A: id or error
```

## Decisions

1. The client calls `authClient.requestPasswordReset()`. Better Auth 1.4 has no `forgetPassword()` method. The endpoint is `/request-password-reset`.
2. Convex code must `await` the Resend call. Convex stops a function after it returns, so a `void` promise can stop before the HTTP request completes. Log the Resend error.
3. The default sender is `onboarding@resend.dev`, the Resend sandbox sender. Resend rejects a sender on a domain that is not verified. Set the `EMAIL_FROM` Convex variable after you verify a domain.

## Consequences

- With the sandbox sender, Resend sends email only to the address of the Resend account owner. This is enough for a one-owner app.
- A Better Auth upgrade can rename client methods again. Read the Better Auth changelog before you upgrade.
