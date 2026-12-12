import { serverEnv } from "./serverEnv";

export type Release = { sha: string | null; env: string };

export function readRelease(): Release {
  const { APP_ENV, SOURCE_COMMIT } = serverEnv("APP_ENV", "SOURCE_COMMIT");
  return { sha: SOURCE_COMMIT ?? null, env: APP_ENV };
}

export function healthResponse(release: Release, method: string): Response {
  return new Response(method === "HEAD" ? null : JSON.stringify({ ok: true, ...release }), {
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
