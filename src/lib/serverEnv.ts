import { z } from "zod";
import { parseEnv, type EnvOf } from "../../convex/env";

const SERVER_ENV_SHAPE = {
  VITE_CONVEX_URL: z.url(),
  VITE_CONVEX_SITE_URL: z.url(),
  APP_ENV: z.string().min(1).default("dev"),
  SOURCE_COMMIT: z.string().min(1).optional(),
};

type ServerEnvName = keyof typeof SERVER_ENV_SHAPE;

export function serverEnv<K extends ServerEnvName>(...names: K[]): EnvOf<typeof SERVER_ENV_SHAPE, K> {
  return parseEnv(SERVER_ENV_SHAPE, process.env, names, "Set each one in `.env.local`.");
}
