import { z } from "zod";
import { type EnvSource, parseEnv, type EnvOf } from "../../convex/env";

const SERVER_ENV_SHAPE = {
  VITE_CONVEX_URL: z.url(),
  VITE_CONVEX_SITE_URL: z.url(),
  APP_ENV: z.string().min(1).default("dev"),
  SHOW_ERROR_DETAIL: z.enum(["true", "false"]).default("false"),
  SOURCE_COMMIT: z.string().min(1).optional(),
};

type ServerEnvName = keyof typeof SERVER_ENV_SHAPE;

const HINT = "Set each one in `.env.local`, or in the runtime env of the app.";

export function serverEnv<K extends ServerEnvName>(...names: K[]): EnvOf<typeof SERVER_ENV_SHAPE, K> {
  return parseEnv(SERVER_ENV_SHAPE, process.env, names, HINT);
}

export type PublicConfig = { convexUrl: string };

export function publicConfig(source: EnvSource): PublicConfig {
  const env = parseEnv(SERVER_ENV_SHAPE, source, ["VITE_CONVEX_URL"], HINT);
  return { convexUrl: env.VITE_CONVEX_URL };
}
