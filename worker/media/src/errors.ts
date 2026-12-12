export type JobErrorKind =
  | "too_long"
  | "youtube_blocked"
  | "download"
  | "convert"
  | "too_big"
  | "stt"
  | "no_speech"
  | "timeout"
  | "internal";

export class JobError extends Error {
  readonly kind: JobErrorKind;

  constructor(kind: JobErrorKind, message: string) {
    super(message);
    this.name = "JobError";
    this.kind = kind;
  }
}

export class CommandError extends Error {
  readonly stderr: string;
  readonly timedOut: boolean;

  constructor(message: string, stderr: string, timedOut: boolean) {
    super(message);
    this.name = "CommandError";
    this.stderr = stderr;
    this.timedOut = timedOut;
  }
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
