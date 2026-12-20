import { cpSync, existsSync, rmSync } from "node:fs";
import { basename } from "node:path";

const SOURCE = "node_modules/@excalidraw/excalidraw/dist/prod/fonts";
const TARGET = "public/excalidraw/fonts";
const SKIPPED_FAMILIES = new Set(["Xiaolai"]);

if (!existsSync(SOURCE)) throw new Error(`Excalidraw fonts are missing at ${SOURCE}. Run pnpm install.`);
rmSync(TARGET, { recursive: true, force: true });
cpSync(SOURCE, TARGET, {
  recursive: true,
  filter: (path) => !SKIPPED_FAMILIES.has(basename(path)),
});
