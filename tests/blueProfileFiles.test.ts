import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const STYLES = ["src/styles/auth.css", "src/styles/profile.css"];
const SCREENS = [
  "src/routes/_tabs/profile.tsx",
  "src/components/AccessTokens.tsx",
  "src/components/ConnectedClients.tsx",
  "src/components/SignInMethods.tsx",
  "src/components/ConsentView.tsx",
  "src/components/AuthForm.tsx",
  "src/components/AuthGuard.tsx",
  "src/components/ErrorNotice.tsx",
  "src/components/RouteError.tsx",
  "src/components/FormField.tsx",
  "src/routes/sign-in.tsx",
  "src/routes/sign-up.tsx",
  "src/routes/forgot-password.tsx",
  "src/routes/reset-password.tsx",
  "src/routes/oauth/consent.tsx",
];

describe("blue Profile, sign-in and error screens", () => {
  it.each(STYLES)("%s uses tokens and cut corners only", (file) => {
    const css = readFileSync(file, "utf8");
    expect(css).not.toMatch(/border-radius/);
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/rgba?\(/);
    expect(css).not.toMatch(/--spice/);
  });

  it.each(SCREENS)("%s has no inline round corners or hard-coded colors", (file) => {
    const source = readFileSync(file, "utf8");
    expect(source).not.toMatch(/borderRadius/);
    expect(source).not.toMatch(/colors\.(accent|card|border)/);
  });
});
