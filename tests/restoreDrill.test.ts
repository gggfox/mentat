import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { FAKE_KEY_ID, FAKE_SECRET, startFakeS3 } from "./support/fakeS3";
import { fakeTool, removeTempDirs, runBash, SAFE_PATH, tempDir } from "./support/shell";

const SCRIPT = join(__dirname, "../scripts/restore-drill.sh");
const TARGET = "happy-otter-123";
const BUCKET = "bucket";
const SECRET_ROW = "private plaintext row";

const FAKE_PNPM = `
[ -z "\${CONVEX_DEPLOY_KEY:-}" ] || { echo "a deploy key is set" >&2; exit 1; }
echo "$*" >>"$FAKE_STATE/calls.txt"
case "$3" in
  function-spec) printf '{"url":"%s","functions":[]}' "$FAKE_URL" ;;
  export) cp "$FAKE_STATE/current.zip" "$6" ;;
  import)
    [ "\${FAKE_IMPORT:-ok}" = "ok" ] || exit 1
    cp "\${FAKE_RESTORED:-$4}" "$FAKE_STATE/current.zip"
    ;;
esac
`;
const FAKE_GH = `case "$3" in BACKUP_S3_ENDPOINT) echo "$FAKE_ENDPOINT" ;; BACKUP_S3_BUCKET) echo "${BUCKET}" ;; esac`;
const FAKE_AGE = `
while [ $# -gt 0 ]; do case "$1" in -d) shift ;; -i) shift 2 ;; -o) out="$2"; shift 2 ;; *) input="$1"; shift ;; esac; done
[ "\${FAKE_AGE_RESULT:-ok}" = "ok" ] || { echo partial >"$out"; exit 1; }
cp "$input" "$out"
`;

function makeZip(files: Record<string, string>): string {
  const dir = tempDir();
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), content);
  }
  execFileSync("zip", ["-qr", "snapshot.zip", ...Object.keys(files)], { cwd: dir, env: { PATH: SAFE_PATH } });
  return join(dir, "snapshot.zip");
}

const FILE = "%PDF fake";
const fileRow = JSON.stringify({
  _id: "kg1",
  size: FILE.length,
  sha256: createHash("sha256").update(FILE).digest("base64"),
});
const EMPTY = {
  "_tables/documents.jsonl": '{"name":"facts"}\n',
  "_storage/documents.jsonl": "",
  "facts/documents.jsonl": "",
};
const BACKUP = {
  "_tables/documents.jsonl": '{"name":"facts"}\n',
  "facts/documents.jsonl": `{"text":"${SECRET_ROW}"}\n{"text":"two"}\n`,
  "_components/betterAuth/user/documents.jsonl": '{"name":"a"}\n',
  "_storage/documents.jsonl": `${fileRow}\n`,
  "_storage/kg1.pdf": FILE,
};

type Drill = {
  target?: string;
  current?: Record<string, string>;
  restored?: Record<string, string>;
  backupName?: string;
  input?: string;
  env?: Record<string, string>;
};

const hoursAgo = (hours: number) =>
  `${new Date(Date.now() - hours * 3_600_000).toISOString().replace(/[-:]|\.\d+/g, "")}-abcdef1`;

let close: (() => Promise<void>) | undefined;
afterEach(async () => {
  await close?.();
  close = undefined;
  removeTempDirs();
});

async function drill(options: Drill = {}) {
  const [bin, state, tmp] = [tempDir(), tempDir(), tempDir()];
  fakeTool(bin, "pnpm", FAKE_PNPM);
  fakeTool(bin, "gh", FAKE_GH);
  fakeTool(bin, "age", FAKE_AGE);
  copyFileSync(makeZip(options.current ?? EMPTY), join(state, "current.zip"));
  writeFileSync(join(state, "identity"), "stub");
  const objects = new Map([
    ["convex/20200101T000000Z-0000000.zip.age", Buffer.from("an old backup")],
    [`convex/${options.backupName ?? hoursAgo(2)}.zip.age`, readFileSync(makeZip(BACKUP))],
  ]);
  const s3 = await startFakeS3(BUCKET, objects);
  close = s3.close;
  const target = options.target ?? TARGET;
  const result = await runBash(SCRIPT, {
    args: [target],
    input: options.input ?? `${FAKE_KEY_ID}\n${FAKE_SECRET}\n${TARGET}\n`,
    env: {
      PATH: `${bin}:${SAFE_PATH}`,
      TMPDIR: tmp,
      HOME: state,
      AGE_IDENTITY_FILE: join(state, "identity"),
      CONVEX_DEPLOY_KEY: "prod:must-not-reach-convex",
      FAKE_STATE: state,
      FAKE_URL: `https://${target}.convex.cloud`,
      FAKE_ENDPOINT: s3.url,
      ...(options.restored ? { FAKE_RESTORED: makeZip(options.restored) } : {}),
      ...options.env,
    },
  });
  const calls = existsSync(join(state, "calls.txt")) ? readFileSync(join(state, "calls.txt"), "utf8") : "";
  expect(readdirSync(tmp), "the work folder is deleted").toEqual([]);
  expect(result.out).not.toContain(SECRET_ROW);
  expect(result.out).not.toContain(FAKE_SECRET);
  return { ...result, calls };
}

describe("restore-drill.sh", { timeout: 30_000 }, () => {
  it("restores the newest backup into an empty deployment and compares it", async () => {
    const { code, out, calls } = await drill();
    expect(code, out).toBe(0);
    expect(out).toContain("DRILL PASSED");
    expect(out).toContain("_components/betterAuth/user 1\n_storage 1\nfacts 2");
    const imports = calls.split("\n").filter((line) => line.includes("convex import"));
    expect(imports).toHaveLength(1);
    expect(imports[0]).toMatch(new RegExp(`--deployment ${TARGET}$`));
    expect(imports[0]).not.toMatch(/--replace|--append|--yes|-y\b/);
  });

  it.each(["proper-gopher-203", "incredible-beagle-285", "prod", "staging", "team:project:prod", ""])(
    "refuses the target '%s' before it calls Convex",
    async (target) => {
      const { code, out, calls } = await drill({ target });
      expect(code).toBe(1);
      expect(out).toContain("DRILL FAILED");
      expect(calls).toBe("");
    },
  );

  it("refuses a target that holds one row", async () => {
    const { code, out, calls } = await drill({ current: { ...EMPTY, "facts/documents.jsonl": "{}\n" } });
    expect(code).toBe(1);
    expect(out).toContain("holds 1 rows");
    expect(calls).not.toContain("convex import");
  });

  it("refuses when Convex selects another deployment", async () => {
    const { code, out, calls } = await drill({ env: { FAKE_URL: "https://proper-gopher-203.convex.cloud" } });
    expect(code).toBe(1);
    expect(out).toContain("not happy-otter-123");
    expect(calls).not.toContain("convex import");
  });

  it("imports nothing when the typed name is different", async () => {
    const { code, calls } = await drill({ input: `${FAKE_KEY_ID}\n${FAKE_SECRET}\nyes\n` });
    expect(code).toBe(1);
    expect(calls).not.toContain("convex import");
  });

  it("stops when the bucket refuses the key", async () => {
    const { code, out } = await drill({ input: `${FAKE_KEY_ID}\nwrong\n${TARGET}\n` });
    expect(code).toBe(1);
    expect(out).toContain("Check the R2 key");
  });

  it.each([
    [{ FAKE_AGE_RESULT: "fail" }, "does not open the backup"],
    [{ FAKE_IMPORT: "fail" }, "The import failed"],
  ])("deletes the plaintext when a step fails: %o", async (env, message) => {
    const { code, out } = await drill({ env });
    expect(code).toBe(1);
    expect(out).toContain(message);
  });

  it("fails when a row is lost", async () => {
    const { code, out } = await drill({ restored: { ...BACKUP, "facts/documents.jsonl": "{}\n" } });
    expect(code).toBe(1);
    expect(out).toContain("row counts are different");
  });

  it("fails when the content of the stored file is different", async () => {
    const { code, out } = await drill({ restored: { ...BACKUP, "_storage/kg1.pdf": "%PDF fakE" } });
    expect(code).toBe(1);
    expect(out).toContain("content of the stored file kg1 is different");
  });

  it("fails when the newest backup is too old", async () => {
    const { code, out } = await drill({ backupName: hoursAgo(50) });
    expect(code).toBe(1);
    expect(out).toContain("50 hours old");
    expect(out).not.toContain("DRILL PASSED");
  });
});
