import { createClient, type GenericCtx } from "@convex-dev/better-auth";
import { convex } from "@convex-dev/better-auth/plugins";
import { components } from "./_generated/api";
import type { DataModel } from "./_generated/dataModel";
import { query } from "./_generated/server";
import { betterAuth } from "better-auth/minimal";
import { Resend } from "resend";
import authConfig from "./auth.config";
import { convexEnv } from "./env";
import { enrich, recordError, withWideEvent } from "./wideEvent";

export const authComponent = createClient<DataModel>(components.betterAuth);

export const createAuth = (ctx: GenericCtx<DataModel>) => {
  const env = convexEnv(
    "SITE_URL",
    "BETTER_AUTH_SECRET",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET"
  );
  return betterAuth({
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.SITE_URL,
    trustedOrigins: [env.SITE_URL, "https://*.vercel.app"],
    database: authComponent.adapter(ctx),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
      sendResetPassword: ({ user, url }) =>
        withWideEvent({ kind: "action", function: "auth:sendResetPassword" }, async () => {
          enrich({ user: { id: user.id }, email: { kind: "password_reset" } });
          const mail = convexEnv("RESEND_API_KEY", "EMAIL_FROM");
          const resend = new Resend(mail.RESEND_API_KEY);
          const { data, error } = await resend.emails.send({
            from: mail.EMAIL_FROM,
            to: user.email,
            subject: "Reset your password",
            html: `<p>Click <a href="${url}">here</a> to reset your password. If you didn't request this, you can safely ignore this email.</p>`,
          });
          enrich({
            email: error
              ? { sent: false, error_name: error.name }
              : { sent: true, provider_id: data?.id ?? "" },
          });
          if (error) recordError(new Error(`Resend refused the email: ${error.name}`));
        }),
    },
    socialProviders: {
      google: {
        clientId: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
      },
    },
    plugins: [convex({ authConfig })],
  });
};

export const getCurrentUser = query({
  args: {},
  handler: async (ctx) => {
    return authComponent.getAuthUser(ctx);
  },
});
