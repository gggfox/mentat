export type Config = {
  siteUrl: string;
  token: string;
  sttApiKey: string;
  sttModel: string;
  sttUrl: string;
  port: number;
  pollMinMs: number;
  pollMaxMs: number;
  downloadTimeoutMs: number;
  convertTimeoutMs: number;
  maxDownloadBytes: number;
  maxPartBytes: number;
  maxParts: number;
  audioBitrateKbps: number;
};

export const WORKER_DEFAULTS = {
  sttModel: "whisper-1",
  sttUrl: "https://api.openai.com/v1/audio/transcriptions",
  port: 8080,
  pollMinMs: 2_000,
  pollMaxMs: 60_000,
  downloadTimeoutMs: 8 * 60_000,
  convertTimeoutMs: 5 * 60_000,
  maxDownloadBytes: 200 * 1024 * 1024,
  maxPartBytes: 24 * 1024 * 1024,
  maxParts: 60,
  audioBitrateKbps: 32,
} as const;

export const REQUIRED_ENV = ["MEDIA_WORKER_TOKEN", "MENTAT_SITE_URL", "STT_API_KEY"] as const;

export type Env = Readonly<Record<string, string | undefined>>;

export function loadConfig(env: Env): Config {
  const missing = REQUIRED_ENV.filter((name) => !env[name]?.trim());
  if (missing.length > 0) throw new Error(`Missing environment variables: ${missing.join(", ")}`);
  const siteUrl = new URL(env["MENTAT_SITE_URL"] ?? "").origin;
  const port = Number(env["PORT"] ?? WORKER_DEFAULTS.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT must be a port number.");
  return {
    ...WORKER_DEFAULTS,
    siteUrl,
    token: env["MEDIA_WORKER_TOKEN"]?.trim() ?? "",
    sttApiKey: env["STT_API_KEY"]?.trim() ?? "",
    port,
  };
}
