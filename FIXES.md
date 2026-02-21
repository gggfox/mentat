# Fixes & Known Issues

## Fixes Applied (Password Reset Feature)

### 1. Client method name mismatch

- **File:** `src/routes/forgot-password.tsx`
- **Problem:** Used `authClient.forgetPassword()` which doesn't exist in Better Auth v1.4.9. The endpoint was renamed to `/request-password-reset`.
- **Fix:** Changed to `authClient.requestPasswordReset()`.

### 2. Unawaited Resend fetch in Convex

- **File:** `convex/auth.ts`
- **Problem:** Used `void resend.emails.send(...)` which Convex killed before the HTTP request completed. Convex requires all async operations to be awaited.
- **Fix:** Changed to `await resend.emails.send(...)` with error logging.

### 3. Invalid default sender address

- **File:** `convex/auth.ts`
- **Problem:** Default `from` address was `noreply@yourdomain.com`, which Resend rejects without a verified domain.
- **Fix:** Changed default to `onboarding@resend.dev` (Resend free tier sandbox sender). Set `EMAIL_FROM` env var in Convex once you verify a custom domain.

---

## Outstanding Issues

### Critical

#### Port mismatch between Vite and env

- **Files:** `vite.config.ts:62`, `.env.local`
- Vite config sets `server.port: 3000` but `VITE_SITE_URL` in `.env.local` may still reference port 3001. This can break auth redirects and cookie handling in local dev.

#### Missing environment variable validation

- **Files:** `convex/auth.ts`, `src/lib/auth-server.ts`, `src/routes/__root.tsx`
- Multiple `!` non-null assertions on `process.env` / `import.meta.env` values (`SITE_URL`, `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `VITE_CONVEX_URL`, `VITE_CONVEX_SITE_URL`). If any are missing, the app crashes with an unhelpful error at runtime.

### High

#### No error boundary

- **File:** `src/routes/__root.tsx`
- No React error boundary is set up. An unhandled error in any route component will crash the entire app with a white screen.

#### Silent mutation failures

- **Files:** `src/context/WeightContext.tsx`, `src/stores/groceryStore.ts`
- Convex mutations use `.catch(console.error)` -- errors are logged to the console but never shown to the user.

#### localStorage can throw

- **Files:** `src/context/WeightContext.tsx:60`, `src/context/ThemeContext.tsx:50`
- `localStorage.setItem` can throw when storage is full or in private browsing mode. No try-catch wrapping these calls.

### Medium

#### Hardcoded error colors

- **Files:** `src/routes/sign-in.tsx`, `src/routes/sign-up.tsx`, `src/routes/forgot-password.tsx`, `src/routes/reset-password.tsx`
- Error banners use hardcoded `#ff4d4f` instead of theme colors, which may look wrong if the theme changes.

#### Missing input validation bounds

- **Files:** `src/routes/_tabs/weight.tsx`, `src/components/QuantityControl.tsx`, `src/components/trip/AddItemModal.tsx`
- Weight input has no upper bound. Quantity can grow unbounded. Price input accepts any string value.

#### Auth proxy error swallowing

- **File:** `vite.config.ts:53-54`
- The auth proxy catch block calls `next(err)` without logging. Proxy failures are invisible during development.

### Low

#### Missing accessibility attributes

- Icon-only buttons across components are missing `aria-label`.
- Form error messages are not linked to inputs via `aria-describedby`.

#### Inconsistent loading states

- **File:** `src/routes/_tabs/profile.tsx`
- Shows plain "Loading..." text while other pages use a spinner animation.
