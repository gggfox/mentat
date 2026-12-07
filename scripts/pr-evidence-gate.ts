import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

const UI_PATHS = [
  /^src\/(components|routes)\/.+\.tsx$/,
  /^src\/styles\/.+\.css$/,
  /^public\/.+\.(png|svg|jpe?g|webp|ico)$/,
];

export const UI_WAIVER = "no-visual-change";

export function isUiPath(path: string): boolean {
  return UI_PATHS.some((pattern) => pattern.test(path));
}

const withoutComments = (body: string) => body.replace(/<!--[\s\S]*?-->/g, "");

export function renderedText(body: string): string {
  return withoutComments(body)
    .replace(/^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1[^\n]*$/gm, "")
    .replace(/`[^`\n]*`/g, "");
}

const IMAGES = [
  /!\[[^\]]*\]\(\s*<?https?:\/\/[^)\s]+/,
  /<img\b[^>]*\bsrc\s*=\s*["']?https?:\/\//i,
  /https:\/\/github\.com\/user-attachments\/assets\/[\w-]+/,
];

export function showsImage(body: string): boolean {
  const text = renderedText(body);
  return IMAGES.some((pattern) => pattern.test(text));
}

export function waiverReason(body: string, line: string): string | null {
  for (const [, key, reason] of renderedText(body).matchAll(/^([\w-]+):[ \t]*(\S.*)$/gm)) {
    if (key?.toLowerCase() === line) return reason?.trim() ?? null;
  }
  return null;
}

export type PullRequest = { author: string; files: string[]; body: string };
export type Verdict = { pass: boolean; message: string };

const LISTED = 10;

export function evidenceGate(pr: PullRequest): Verdict {
  if (pr.author.endsWith("[bot]")) {
    return { pass: true, message: `${pr.author} opened this pull request. No evidence is necessary.` };
  }
  const files = pr.files.filter(isUiPath);
  if (files.length === 0) {
    return { pass: true, message: "This pull request changes no UI file. No evidence is necessary." };
  }
  const changes = `This pull request changes ${files.length} UI file(s)`;
  if (showsImage(pr.body)) {
    return { pass: true, message: `${changes} and its description shows an image.` };
  }
  const reason = waiverReason(pr.body, UI_WAIVER);
  if (reason) {
    return { pass: true, message: `${changes}. The author states that no screen changes: ${reason}` };
  }
  const more = files.length > LISTED ? [`  ... and ${files.length - LISTED} more`] : [];
  return {
    pass: false,
    message: [
      `${changes} and its description shows no image:`,
      ...files.slice(0, LISTED).map((file) => `  ${file}`),
      ...more,
      "",
      "Add a screenshot of the changed screen to the Evidence section of the description.",
      `If the change has no visible effect, add this line to the description: ${UI_WAIVER}: <reason>`,
    ].join("\n"),
  };
}

const gh = (args: string[]) =>
  execFileSync("gh", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

function readPullRequest(number: string): PullRequest {
  const pr: { body: string | null; user: { login: string } } = JSON.parse(
    gh(["api", `repos/{owner}/{repo}/pulls/${number}`]),
  );
  const files = gh(["api", "--paginate", `repos/{owner}/{repo}/pulls/${number}/files`, "--jq", ".[].filename"]);
  return { author: pr.user.login, body: pr.body ?? "", files: files.split("\n").filter(Boolean) };
}

function fromArgs([first = "", second, ...rest]: string[]): PullRequest {
  if (first === "--body" && second) return { author: "local", body: readFileSync(second, "utf8"), files: rest };
  if (/^\d+$/.test(first)) return readPullRequest(first);
  throw new Error("Usage: node scripts/pr-evidence-gate.ts <PR number> | --body <file> <changed path>...");
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const out = evidenceGate(fromArgs(process.argv.slice(2)));
  console.log(out.message);
  if (!out.pass && process.env.GITHUB_ACTIONS === "true") {
    console.log(`::error title=Evidence is missing::${out.message.split("\n")[0]}`);
  }
  process.exit(out.pass ? 0 : 1);
}
