import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { fakeTool, removeTempDirs, runBash, SAFE_PATH, tempDir } from "./support/shell";

const root = join(__dirname, "..");
const UPLOAD = join(root, ".github/scripts/backup-upload.sh");
const PREFLIGHT = join(root, ".github/scripts/backup-preflight.sh");
const OWNER = `age1${"q".repeat(58)}`;
const OFFLINE = `age1${"p".repeat(58)}`;
const NAME = "20261225T073000Z-abcdef1";
const PLAINTEXT = "private plaintext row";

const FAKE_AWS = `
args=()
while [ $# -gt 0 ]; do
  case "$1" in --endpoint-url) shift 2 ;; --no-progress) shift ;; *) args+=("$1"); shift ;; esac
done
key() { printf '%s' "\${1#s3://*/}"; }
[ "\${args[1]}" != "\${FAKE_AWS_FAILS:-none}" ] || exit 1
case "\${args[1]}" in
  cp) mkdir -p "$FAKE_S3/convex"; head -c "\${FAKE_UPLOAD_BYTES:-999999}" "\${args[2]}" >"$FAKE_S3/$(key "\${args[3]}")" ;;
  ls) for f in "$FAKE_S3/$(key "\${args[2]}")"*; do echo "2026-12-25 07:30:00 $(wc -c <"$f") $(basename "$f")"; done ;;
  rm) rm "$FAKE_S3/$(key "\${args[2]}")" ;;
esac
`;
const FAKE_AGE = `
recipients=""
while [ $# -gt 0 ]; do
  case "$1" in -r) recipients="$recipients $2"; shift 2 ;; -o) out="$2"; shift 2 ;; *) input="$1"; shift ;; esac
done
{ echo "recipients:$recipients"; cat "$input"; } >"$out"
`;

afterEach(removeTempDirs);

function setup(recipients = `# owner\n${OWNER}\n\n# offline\n${OFFLINE}\n`) {
  const [cwd, bin, store] = [tempDir(), tempDir(), tempDir()];
  mkdirSync(join(cwd, ".github"));
  writeFileSync(join(cwd, ".github/backup-recipients.txt"), recipients);
  writeFileSync(join(cwd, "row.txt"), PLAINTEXT);
  execFileSync("zip", ["-q0", "export.zip", "row.txt"], { cwd, env: { PATH: SAFE_PATH } });
  fakeTool(bin, "aws", FAKE_AWS);
  fakeTool(bin, "age", FAKE_AGE);
  return { cwd, bin, store, exportFile: join(cwd, "export.zip") };
}

type Setup = ReturnType<typeof setup>;

const stored = (s: Setup) => (existsSync(join(s.store, "convex")) ? readdirSync(join(s.store, "convex")).sort() : []);

async function upload(s: Setup, env: Record<string, string> = {}) {
  const result = await runBash(UPLOAD, {
    cwd: s.cwd,
    env: {
      PATH: `${s.bin}:${SAFE_PATH}`,
      FAKE_S3: s.store,
      EXPORT_FILE: s.exportFile,
      BACKUP_S3_BUCKET: "bucket",
      BACKUP_S3_ENDPOINT: "https://example.test",
      BACKUP_NAME: NAME,
      ...env,
    },
  });
  expect(existsSync(s.exportFile), "the plaintext is deleted").toBe(false);
  expect(existsSync(`${s.exportFile}.age`)).toBe(false);
  return result;
}

function addOldBackups(s: Setup, days: string[]) {
  mkdirSync(join(s.store, "convex"));
  for (const day of days) writeFileSync(join(s.store, "convex", `202612${day}T073000Z-0000000.zip.age`), "old");
}

describe("backup-upload.sh", () => {
  it("encrypts to each recipient and uploads", async () => {
    const s = setup();
    const { code, out } = await upload(s);
    expect(code, out).toBe(0);
    expect(stored(s)).toEqual([`${NAME}.zip.age`]);
    const [first] = readFileSync(join(s.store, "convex", `${NAME}.zip.age`), "utf8").split("\n");
    expect(first?.split(" ").slice(1).sort()).toEqual([OFFLINE, OWNER]);
  });

  it("keeps only the newest copies and leaves other objects", async () => {
    const s = setup();
    addOldBackups(s, ["01", "02", "03"]);
    writeFileSync(join(s.store, "convex", "notes.txt"), "not a backup");
    const { code, out } = await upload(s, { KEEP: "2" });
    expect(code, out).toBe(0);
    expect(out).toContain("Kept 2 backups. Removed 2.");
    expect(stored(s)).toEqual(["20261203T073000Z-0000000.zip.age", `${NAME}.zip.age`, "notes.txt"]);
  });

  it.each([{ FAKE_UPLOAD_BYTES: "10" }, { FAKE_AWS_FAILS: "cp" }, { FAKE_AWS_FAILS: "ls" }])(
    "removes no old copy when the new copy is not proved: %o",
    async (env) => {
      const s = setup();
      addOldBackups(s, ["01", "02"]);
      const { code } = await upload(s, { KEEP: "1", ...env });
      expect(code).not.toBe(0);
      expect(stored(s)).toEqual(
        expect.arrayContaining(["20261201T073000Z-0000000.zip.age", "20261202T073000Z-0000000.zip.age"]),
      );
    },
  );

  it("refuses an export over the size limit and uploads nothing", async () => {
    const s = setup();
    const { code, out } = await upload(s, { MAX_BYTES: "64" });
    expect(code).toBe(1);
    expect(out).toContain("Backup too large");
    expect(stored(s)).toEqual([]);
  });

  it("has a default limit of 2 GiB and 30 copies", () => {
    const source = readFileSync(UPLOAD, "utf8");
    expect(source).toContain(`MAX_BYTES:-${2 * 1024 ** 3}}`);
    expect(source).toContain("KEEP:-30}");
  });

  it.each(["", "cut ZIP"])("refuses an export that is not a ZIP file: '%s'", async (content) => {
    const s = setup();
    writeFileSync(s.exportFile, content);
    const { code } = await upload(s);
    expect(code).toBe(1);
    expect(stored(s)).toEqual([]);
  });

  it.each([
    ["one recipient", `${OWNER}\n`],
    ["the same recipient two times", `${OWNER}\n${OWNER}\n`],
    ["a line that is not a public key", `${OWNER}\n${OFFLINE}\nPLACEHOLDER\n`],
    ["an empty file", ""],
  ])("refuses %s", async (_name, recipients) => {
    const s = setup(recipients);
    const { code, out } = await upload(s);
    expect(code).toBe(1);
    expect(out).toContain("No backup was uploaded");
    expect(stored(s)).toEqual([]);
  });

  it.each(["0", "91", "all"])("refuses KEEP=%s", async (keep) => {
    expect((await upload(setup(), { KEEP: keep })).code).toBe(1);
  });

  const hasAge = existsSync("/opt/homebrew/bin/age") || existsSync("/usr/bin/age");
  it.skipIf(!hasAge)("makes a file that each key alone opens (real age, throwaway keys)", async () => {
    const env = { PATH: SAFE_PATH };
    const dir = tempDir();
    const identities = ["owner", "offline"].map((name) => join(dir, name));
    const recipients = identities.map((identity) => {
      execFileSync("age-keygen", ["-o", identity], { env, stdio: "ignore" });
      return execFileSync("age-keygen", ["-y", identity], { env, encoding: "utf8" });
    });
    const s = setup(recipients.join(""));
    rmSync(join(s.bin, "age"));
    const { code, out } = await upload(s);
    expect(code, out).toBe(0);
    const object = join(s.store, "convex", `${NAME}.zip.age`);
    expect(readFileSync(object, "latin1")).not.toContain(PLAINTEXT);
    for (const identity of identities) {
      expect(execFileSync("age", ["-d", "-i", identity, object], { env }).toString("latin1")).toContain(PLAINTEXT);
    }
  });
});

describe("backup-preflight.sh", () => {
  const BUCKET = {
    HAS_BACKUP_S3_ENDPOINT: "true",
    HAS_BACKUP_S3_BUCKET: "true",
    HAS_BACKUP_S3_ACCESS_KEY_ID: "true",
    HAS_BACKUP_S3_SECRET_ACCESS_KEY: "true",
  };

  async function preflight(env: Record<string, string>) {
    const dir = tempDir();
    const [output, summary] = [join(dir, "output"), join(dir, "summary")];
    writeFileSync(output, "");
    writeFileSync(summary, "");
    const result = await runBash(PREFLIGHT, { env: { GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: summary, ...env } });
    return { ...result, output: readFileSync(output, "utf8"), summary: readFileSync(summary, "utf8") };
  }

  it("is ready when each value is there", async () => {
    const { code, output } = await preflight({ ...BUCKET, HAS_CONVEX_DEPLOY_KEY: "true" });
    expect(code).toBe(0);
    expect(output).toBe("ready=true\n");
  });

  it("skips with a warning before the bucket is set up", async () => {
    const { code, out, output, summary } = await preflight({ HAS_CONVEX_DEPLOY_KEY: "true" });
    expect(code).toBe(0);
    expect(output).toBe("ready=false\n");
    expect(out).toContain("::warning title=NO BACKUP WAS TAKEN::");
    expect(summary).toContain("## NO BACKUP WAS TAKEN");
  });

  it.each([...Object.keys(BUCKET), "HAS_CONVEX_DEPLOY_KEY"])("fails when only %s is false", async (name) => {
    const { code, out, output } = await preflight({ ...BUCKET, HAS_CONVEX_DEPLOY_KEY: "true", [name]: "false" });
    expect(code).toBe(1);
    expect(out).toContain(`no value for: ${name.replace("HAS_", "")}.`);
    expect(output).toBe("");
  });
});

describe("backup-offsite.yml", () => {
  const workflow = readFileSync(join(root, ".github/workflows/backup-offsite.yml"), "utf8");
  const recipients = readFileSync(join(root, ".github/backup-recipients.txt"), "utf8");
  const [, preflight = "", backup = "", alert = ""] = workflow.split(/^ {2}(?=(?:preflight|backup|alert):$)/m);

  it("runs from main only, each night, at another hour than the mail backup", () => {
    expect(workflow).toMatch(/cron: '30 7 \* \* \*'/);
    expect(preflight).toContain("if: github.ref == 'refs/heads/main'");
    expect(backup).toContain("if: needs.preflight.outputs.ready == 'true'");
  });

  it("gives the preflight no secret value", () => {
    const uses = [...preflight.matchAll(/\$\{\{ (secrets\.[^}]+) \}\}/g)].map((match) => match[1]);
    expect(uses).toHaveLength(3);
    for (const use of uses) expect(use).toMatch(/ != ''$/);
  });

  it("holds public keys only, and CI gets no private key", () => {
    expect(recipients.match(/^age1/gm)).toHaveLength(2);
    expect(recipients).not.toMatch(/AGE-SECRET-KEY/);
    expect(workflow).not.toMatch(/AGE_KEY|SECRET-KEY|age -d/);
  });

  it("alerts on a failed or cancelled job, and only the alert can write issues", () => {
    expect(alert).toMatch(/always\(\).*'failure'.*'cancelled'/);
    expect(alert).toContain("needs: [preflight, backup]");
    expect(alert).toContain("issues: write");
    expect(preflight + backup).not.toContain("write");
  });

  it("always removes the plaintext", () => {
    expect(backup).toMatch(/if: always\(\)\n {8}run: rm -f "\$RUNNER_TEMP\/export\.zip"/);
  });
});
