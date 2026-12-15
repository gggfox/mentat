import { z } from "zod";

export type EnvSource = Readonly<Record<string, string | undefined>>;

type Shape = Record<string, z.ZodType>;

export type EnvOf<S extends Shape, K extends keyof S> = {
  [N in K]: z.output<S[N]>;
};

export class EnvError extends Error {
  override name = "EnvError";
}

export function parseEnv<S extends Shape, K extends keyof S & string>(
  shape: S,
  source: EnvSource,
  names: readonly K[],
  hint: string,
): EnvOf<S, K> {
  const values: Record<string, unknown> = {};
  const problems: string[] = [];
  for (const name of names) {
    const raw = source[name] === "" ? undefined : source[name];
    const result = shape[name].safeParse(raw);
    if (result.success) values[name] = result.data;
    else problems.push(`${name} (${raw === undefined ? "missing" : "not valid"})`);
  }
  if (problems.length > 0) {
    throw new EnvError(`Bad environment variables: ${problems.join(", ")}. ${hint}`);
  }
  return values as EnvOf<S, K>;
}

const text = z.string().min(1);
const flag = z.enum(["true", "false"]).default("false");

export const CONVEX_ENV_SHAPE = {
  SITE_URL: z.url(),
  CONVEX_SITE_URL: z.url(),
  BETTER_AUTH_SECRET: text,
  GOOGLE_CLIENT_ID: text,
  GOOGLE_CLIENT_SECRET: text,
  RESEND_API_KEY: text,
  EMAIL_FROM: text.default("onboarding@resend.dev"),
  OPENROUTER_API_KEY: text,
  OCR_ENGINE: z.enum(["openrouter", "docling"]).default("openrouter"),
  DOCLING_URL: z.url(),
  DOCLING_TOKEN: text,
  REFRESH_ENABLED: flag,
  MEDIA_WORKER_TOKEN: text.min(32),
} satisfies Shape;

export type ConvexEnvName = keyof typeof CONVEX_ENV_SHAPE;

export type FlagName = Extract<ConvexEnvName, `${string}_ENABLED`>;

const CONVEX_HINT = "Set each one with `pnpm exec convex env set <NAME> <value>`.";

export function parseConvexEnv<K extends ConvexEnvName>(
  source: EnvSource,
  names: readonly K[],
): EnvOf<typeof CONVEX_ENV_SHAPE, K> {
  return parseEnv(CONVEX_ENV_SHAPE, source, names, CONVEX_HINT);
}

/**
 * Reads the named Convex variables at call time.
 * Convex loads modules before the deployment variables exist, so do not call it at module load.
 */
export function convexEnv<K extends ConvexEnvName>(...names: K[]): EnvOf<typeof CONVEX_ENV_SHAPE, K> {
  return parseConvexEnv(typeof process === "undefined" ? {} : process.env, names);
}

export function flagEnabled(name: FlagName): boolean {
  return convexEnv(name)[name] === "true";
}
