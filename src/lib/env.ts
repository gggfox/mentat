import { z } from "zod";
import { parseEnv, type EnvOf } from "../../convex/env";

/** List `VITE_*` names only: Vite puts them in the client bundle. */

const CLIENT_ENV_SHAPE = {
  VITE_CONVEX_URL: z.url(),
};

export function clientEnv(): EnvOf<typeof CLIENT_ENV_SHAPE, "VITE_CONVEX_URL"> {
  return parseEnv(
    CLIENT_ENV_SHAPE,
    { VITE_CONVEX_URL: import.meta.env["VITE_CONVEX_URL"] },
    ["VITE_CONVEX_URL"],
    "Set each one in `.env.local`.",
  );
}
