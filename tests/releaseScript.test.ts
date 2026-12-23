import { spawn } from "node:child_process";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const SCRIPT = join(__dirname, "../.github/scripts/release.sh");
const NEW_SHA = "a".repeat(40);
const PREVIOUS_SHA = "b".repeat(40);
const API_KEY = "stub-api-key";
const MISSING_SHA = "c".repeat(40);
const FAKE_BIN = mkdtempSync(join(tmpdir(), "release-bin-"));
writeFileSync(join(FAKE_BIN, "docker"), `#!/bin/sh\ncase "$*" in *${MISSING_SHA}*) exit 1 ;; esac\nexit 0\n`);
chmodSync(join(FAKE_BIN, "docker"), 0o755);
const POLLS_UNTIL_FINAL = 2;

type Outcome = "done" | "error" | "cancelled" | "running";
type Deployment = { deploymentId: string; title: string; status: string; createdAt?: string };
type Options = {
  serving: string;
  healthDown?: boolean;
  dockerImage?: string;
  history?: Deployment[];
  outcomes?: Outcome[];
  listAnswer?: { code: number; body: unknown };
  listFailures?: number;
};

let close: (() => Promise<void>) | undefined;
let stopScript: (() => void) | undefined;

afterEach(async () => {
  stopScript?.();
  stopScript = undefined;
  await close?.();
  close = undefined;
});

async function readJson(request: IncomingMessage) {
  let text = "";
  for await (const chunk of request) text += String(chunk);
  return JSON.parse(text);
}

function send(response: ServerResponse, code: number, body: unknown) {
  response.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify(body));
}

class FakeHost {
  readonly images: string[] = [];
  readonly healthAnswers: string[] = [];
  readonly deployments: Deployment[] = [{ deploymentId: "old", title: "Manual deployment", status: "done" }];
  private container: { name: string; sha: string };
  private pollsLeft = 0;
  private outcomes: Outcome[];
  private listFailuresLeft: number;

  constructor(private readonly options: Options) {
    this.container = { name: "old", sha: options.serving };
    this.outcomes = [...(options.outcomes ?? ["done"])];
    this.listFailuresLeft = options.listFailures ?? 0;
    this.deployments.push(...(options.history ?? []));
  }

  async handle(request: IncomingMessage, response: ServerResponse) {
    const path = new URL(request.url ?? "/", "http://stub").pathname;
    if (path === "/healthz") return this.health(response);
    if (request.headers["x-api-key"] !== API_KEY) return send(response, 401, {});
    if (path === "/api/application.update") {
      this.images.push((await readJson(request)).dockerImage);
      return send(response, 200, {});
    }
    if (path === "/api/application.deploy") {
      const { title } = await readJson(request);
      const deploymentId = `new-${this.images.length}`;
      this.deployments.unshift({ deploymentId, title: title ?? "Manual deployment", status: "running" });
      this.pollsLeft = POLLS_UNTIL_FINAL;
      return send(response, 200, {});
    }
    if (path === "/api/deployment.allByType") return this.list(response);
    if (path === "/api/application.one") return send(response, 200, { dockerImage: this.options.dockerImage ?? "" });
    return send(response, 404, {});
  }

  private health(response: ServerResponse) {
    this.healthAnswers.push(this.container.name);
    if (this.options.healthDown) return send(response, 504, {});
    send(response, 200, { ok: true, sha: this.container.sha, env: "staging" });
  }

  private list(response: ServerResponse) {
    const { listAnswer } = this.options;
    if (listAnswer) return send(response, listAnswer.code, listAnswer.body);
    if (this.listFailuresLeft > 0) {
      this.listFailuresLeft--;
      return send(response, 503, {});
    }
    const latest = this.deployments[0];
    if (latest?.status === "running" && --this.pollsLeft <= 0) this.finish(latest);
    send(response, 200, this.deployments);
  }

  private finish(latest: Deployment) {
    if (this.outcomes[0] === "running") return;
    latest.status = this.outcomes.shift() ?? "done";
    const sha = this.images.at(-1)?.split(":").at(-1);
    if (latest.status === "done" && sha) this.container = { name: latest.deploymentId, sha };
  }
}

async function release(options: Options, env: Record<string, string> = {}, args: string[] = []) {
  const host = new FakeHost(options);
  const server = createServer((request, response) => void host.handle(request, response));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  close = () => new Promise((resolve) => server.close(() => resolve()));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("The stub server has no port.");
  const url = `http://127.0.0.1:${address.port}`;

  const child = spawn("bash", [SCRIPT, ...args], {
    detached: true,
    env: {
      PATH: `${FAKE_BIN}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin`,
      DEPLOY_ENV: "staging",
      HEALTH_BASE_URL: url,
      NEW_SHA,
      DOKPLOY_URL: url,
      DOKPLOY_API_KEY: API_KEY,
      DOKPLOY_APP_ID: "stub-app",
      DEPLOY_TIMEOUT_SECONDS: "20",
      DEPLOY_INTERVAL_SECONDS: "0.1",
      GATE_TIMEOUT_SECONDS: "5",
      TIMEOUT_SECONDS: "5",
      INTERVAL_SECONDS: "0.1",
      REACH_ATTEMPTS: "3",
      REACH_DELAY_SECONDS: "0.1",
      HEALTH_ATTEMPTS: "2",
      HEALTH_DELAY_SECONDS: "0.1",
      ...env,
    },
  });
  stopScript = () => {
    if (child.exitCode === null && child.pid !== undefined) process.kill(-child.pid);
  };
  let output = "";
  let stdout = "";
  child.stdout.on("data", (chunk) => {
    output += String(chunk);
    stdout += String(chunk);
  });
  child.stderr.on("data", (chunk) => (output += String(chunk)));
  const code = await new Promise<number | null>((resolve) => child.on("close", resolve));
  expect(output).not.toContain(API_KEY);
  return { code, output, stdout: stdout.trim(), host };
}

describe("release.sh", { timeout: 30_000 }, () => {
  it("does not let the old container pass the gate when the same commit deploys again", async () => {
    const { code, host } = await release({ serving: NEW_SHA });
    expect(code).toBe(0);
    expect(host.healthAnswers).toEqual(["new-1"]);
  });

  it.each(["error", "cancelled"] as const)("rolls back when the deployment ends with %s", async (outcome) => {
    const { code, output, host } = await release({ serving: PREVIOUS_SHA, outcomes: [outcome] }, { PREVIOUS_SHA });
    expect(code).toBe(1);
    expect(output).toContain(`ended with the status ${outcome}`);
    expect(output).toContain("title=Rolled back");
    expect(host.images.map((image) => image.split(":").at(-1))).toEqual([NEW_SHA, PREVIOUS_SHA]);
    expect(host.healthAnswers).toEqual(["new-2"]);
  });

  it("stops the wait at the limit", async () => {
    const { code, output, host } = await release(
      { serving: NEW_SHA, outcomes: ["running"] },
      { DEPLOY_TIMEOUT_SECONDS: "1" },
    );
    expect(code).toBe(1);
    expect(output).toContain("did not finish in 1 seconds. Last status: running.");
    expect(host.healthAnswers).toEqual([]);
  });

  it.each([
    { code: 403, body: {} },
    { code: 200, body: { data: [] } },
  ])("deploys nothing when the deployment list answers $code $body", async (listAnswer) => {
    const { code, output, host } = await release({ serving: PREVIOUS_SHA, listAnswer }, { PREVIOUS_SHA });
    expect(code).toBe(1);
    expect(output).toContain("Nothing was deployed");
    expect(host.images).toEqual([]);
  });

  it("deploys when Dokploy answers again after a short outage", async () => {
    const { code, output, host } = await release({ serving: PREVIOUS_SHA, listFailures: 2 }, { PREVIOUS_SHA });
    expect(code).toBe(0);
    expect(output).toContain("attempt 2 of 3");
    expect(host.images).toEqual([`ghcr.io/gggfox/mentat:${NEW_SHA}`]);
  });

  it("deploys nothing when Dokploy does not answer in all attempts", async () => {
    const { code, output, host } = await release({ serving: PREVIOUS_SHA, listFailures: 3 }, { PREVIOUS_SHA });
    expect(code).toBe(1);
    expect(output).toContain("after 3 attempts");
    expect(host.images).toEqual([]);
  });

  it("only checks Dokploy in the preflight mode", async () => {
    const { code, output, host } = await release({ serving: PREVIOUS_SHA }, {}, ["preflight"]);
    expect(code).toBe(0);
    expect(output).toContain("Dokploy answers");
    expect(host.images).toEqual([]);
    expect(host.healthAnswers).toEqual([]);
  });
});

const pastRelease = (sha: string, createdAt: string, status = "done") => ({
  deploymentId: `d-${createdAt}`,
  title: `Release ${sha} (stub-uuid)`,
  status,
  createdAt,
});

describe("release.sh previous", { timeout: 30_000 }, () => {
  it("gives the sha of /healthz as the rollback target", async () => {
    const { code, stdout } = await release({ serving: PREVIOUS_SHA }, {}, ["previous"]);
    expect(code).toBe(0);
    expect(stdout).toBe(PREVIOUS_SHA);
  });

  it("gives the last finished Dokploy release when /healthz does not answer", async () => {
    const history = [
      pastRelease(MISSING_SHA, "2026-12-19T00:00:00Z"),
      pastRelease(PREVIOUS_SHA, "2026-12-20T00:00:00Z"),
      pastRelease(NEW_SHA, "2026-12-21T00:00:00Z", "error"),
    ];
    const { code, output, stdout, host } = await release(
      { serving: PREVIOUS_SHA, healthDown: true, history, dockerImage: `ghcr.io/gggfox/mentat:${NEW_SHA}` },
      {},
      ["previous"],
    );
    expect(code).toBe(0);
    expect(output).toContain("attempt 2 of 2");
    expect(stdout).toBe(PREVIOUS_SHA);
    expect(host.images).toEqual([]);
  });

  it("uses the Dokploy image tag when no finished deployment names a release", async () => {
    const { code, stdout } = await release(
      { serving: PREVIOUS_SHA, healthDown: true, dockerImage: `ghcr.io/gggfox/mentat:${PREVIOUS_SHA}` },
      {},
      ["previous"],
    );
    expect(code).toBe(0);
    expect(stdout).toBe(PREVIOUS_SHA);
  });

  it("stops when no source gives the running release", async () => {
    const { code, output, stdout } = await release({ serving: PREVIOUS_SHA, healthDown: true }, {}, ["previous"]);
    expect(code).toBe(1);
    expect(output).toContain("Neither /healthz nor Dokploy");
    expect(stdout).toBe("");
  });

  it("stops when the image of the running release does not exist", async () => {
    const { code, output } = await release({ serving: MISSING_SHA }, {}, ["previous"]);
    expect(code).toBe(1);
    expect(output).toContain("No rollback is possible");
  });

  it("gives no target and passes when the new commit runs already", async () => {
    const { code, stdout } = await release({ serving: NEW_SHA }, {}, ["previous"]);
    expect(code).toBe(0);
    expect(stdout).toBe("");
  });

  it("gives the running sha without NEW_SHA in the running mode", async () => {
    const history = [pastRelease(PREVIOUS_SHA, "2026-12-20T00:00:00Z")];
    const { code, stdout } = await release({ serving: PREVIOUS_SHA, healthDown: true, history }, { NEW_SHA: "" }, [
      "running",
    ]);
    expect(code).toBe(0);
    expect(stdout).toBe(PREVIOUS_SHA);
  });
});
