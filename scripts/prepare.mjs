#!/usr/bin/env node
// Install-time prepare hook.
//
// The prebuilt lib/ output is committed and shipped in the tarball, so a
// plain "pnpm install" from a git dependency does not need to rebuild.
// Some hosts (e.g. DeepSeek Harness) run prepare inside a minimal shell
// where pnpm is not on PATH, which previously caused:
//   sh: pnpm: command not found / spawn ENOENT
//
// This script skips the build when the runtime files already exist. If they
// are missing, it tries to locate pnpm robustly and rebuild; if pnpm cannot
// be found it fails with an actionable message instead of a cryptic ENOENT.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = dirname(dirname(fileURLToPath(import.meta.url)));
const runtimeFiles = [
  "lib/index.js",
  "lib/client.js",
  "lib/typert.host.js",
  "lib/collect-publish.mjs",
];

const missingFiles = runtimeFiles.filter((file) => !existsSync(join(rootDir, file)));
if (missingFiles.length === 0) {
  console.log("[prepare] prebuilt lib/ present, skipping build (no pnpm needed)");
  process.exit(0);
}

console.log(`[prepare] missing runtime files: ${missingFiles.join(", ")}; attempting rebuild`);

function findPnpm() {
  for (const candidate of ["pnpm", "corepack pnpm"]) {
    try {
      execFileSync("sh", ["-c", `${candidate} --version`], {
        cwd: rootDir,
        stdio: "ignore",
      });
      return candidate;
    } catch {
      // try next
    }
  }
  return null;
}

const pnpmCmd = findPnpm();
if (!pnpmCmd) {
  console.error(
    "[prepare] pnpm not found on PATH and prebuilt lib/ is missing.\n" +
      "Install pnpm (corepack enable) or restore the committed lib/ files, then retry.",
  );
  process.exit(1);
}

try {
  execFileSync("sh", ["-c", `${pnpmCmd} run build`], {
    cwd: rootDir,
    stdio: "inherit",
  });
} catch (error) {
  console.error("[prepare] rebuild failed:", error.message);
  process.exit(1);
}
