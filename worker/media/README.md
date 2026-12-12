# Media worker

The worker turns the audio of a link into text. It runs outside Convex, because a Convex action cannot run `yt-dlp` or `ffmpeg`. See issue #2 and issue #136.

```mermaid
flowchart LR
  P[POST /media/claim] --> L{Job?}
  L -- no --> S[Sleep with backoff] --> P
  L -- yes --> C{Duration within the limit?}
  C -- no --> F[POST /media/fail]
  C -- yes --> D[yt-dlp audio only] --> M[ffmpeg mono 32 kbps parts]
  M --> T[whisper-1 for each part] --> R[POST /media/complete]
  T -- error --> F
```

## Environment variables

| Name | Use |
| --- | --- |
| `MEDIA_WORKER_TOKEN` | Bearer token for `/media/*`. It must equal the Convex variable of the same name. |
| `MENTAT_SITE_URL` | The Convex HTTP actions URL (`*.convex.site`). |
| `STT_API_KEY` | The OpenAI key for `whisper-1`. |
| `PORT` | Optional. The port of `/healthz`. The default is `8080`. |

The worker exits at start when a required variable is missing. The error names the variable and never prints a value.

## Limits

1. Convex sets the limits: 30 minutes for each job, 3 attempts, a 20-minute lease, 10 active jobs for each user and USD 5 for each month.
2. The worker runs one job at a time.
3. The worker reads the duration with `yt-dlp --dump-json` and fails a long job before the download.
4. The download has a timeout of 8 minutes and a size limit of 200 MB.
5. `ffmpeg` writes mono 32 kbps parts. Each part stays under 24 MB, below the 25 MB limit of the API.

## Log

The worker writes one JSON line for each job with the event name `media_job`. The fields are `job_id`, `attempt`, `platform`, `audio_seconds`, `parts`, `stt_ms`, `total_ms`, `outcome` and `error_type`.

A YouTube 403 or PO token error becomes a clear error text on the Document. Cookies are out of scope.

## Health check

`GET /healthz` answers 200 while the poll loop is alive. The Docker `HEALTHCHECK` calls it.

## Commands

| Command | What it does |
| --- | --- |
| `docker build -t mentat-media-worker worker/media` | Builds the image. |
| `nice -n 10 pnpm exec vitest run worker --maxWorkers=2` | Runs the tests. They use stubs and make no paid call. |
| `pnpm exec tsc -p worker/media --noEmit` | Type-checks the worker. |

The Dokploy steps are in issue #138.
