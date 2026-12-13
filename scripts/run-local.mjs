import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(scriptDir, "..");
const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
const nextBinary = process.platform === "win32"
  ? resolve(projectRoot, "node_modules", ".bin", "next.cmd")
  : resolve(projectRoot, "node_modules", ".bin", "next");

function run(args) {
  const result = spawnSync(npmCommand, args, {
    cwd: projectRoot,
    stdio: "inherit",
    // Windows batch files require cmd.exe. Only pass fixed arguments here.
    shell: process.platform === "win32",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (!existsSync(nextBinary) || !existsSync(resolve(projectRoot, "node_modules/next/dist/bin/next"))) {
  console.log("Installing locked dependencies...");
  // npm 10 attempts a node-gyp build despite better-sqlite3 shipping prebuilds.
  run(process.platform === "win32" ? ["ci", "--ignore-scripts"] : ["ci"]);
  if (process.platform === "win32") run(["rebuild", "esbuild"]);
}

run(["run", "dev"]);
