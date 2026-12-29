// Where effectcraft-cli is on this computer: $EFFECTCRAFT_CLI, the PATH, then each system's default
// install folders. Imported by the other scripts; run alone it prints the path and the version.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export function findCli() {
  const exe = process.platform === "win32" ? "effectcraft-cli.exe" : "effectcraft-cli";
  const tries = [];
  if (process.env.EFFECTCRAFT_CLI) tries.push(process.env.EFFECTCRAFT_CLI);
  const which = spawnSync(process.platform === "win32" ? "where" : "which", [exe], { encoding: "utf8" });
  if (which.status === 0) tries.push(which.stdout.split(/\r?\n/)[0].trim());
  if (process.platform === "win32") {
    for (const base of [process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "Programs"), process.env.ProgramFiles, process.env["ProgramFiles(x86)"]])
      if (base) tries.push(join(base, "ArtCraft", "EffectCraft", exe));
  } else if (process.platform === "darwin") {
    tries.push(join(homedir(), ".local", "bin", exe), "/Applications/EffectCraft.app/Contents/MacOS/effectcraft-cli",
      join(homedir(), "Applications", "EffectCraft.app", "Contents", "MacOS", "effectcraft-cli"));
  } else {
    tries.push("/usr/bin/effectcraft-cli", join(homedir(), ".local", "bin", exe));
  }
  return tries.find((p) => p && existsSync(p)) || null;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const cli = findCli();
  if (!cli) { console.error("effectcraft-cli not found: install EffectCraft (mcp/effectcraft's README), or set EFFECTCRAFT_CLI"); process.exit(1); }
  const v = spawnSync(cli, ["--version"], { encoding: "utf8" });
  console.log(`${cli}\n${(v.stdout || v.stderr).trim()}`);
}
