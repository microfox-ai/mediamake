#!/usr/bin/env node
// What the installed EffectCraft can do, from an empty session: the same two questions as EffectCraft's
// own scripts/probe.sh (copied beside this file, unchanged), for any system, finding the CLI by itself.
//
//   node probe.mjs                 version, command and effect counts, renderer, export formats
//   node probe.mjs <filter>        the matching commands with their params and JSON Schemas (e.g. prop.set)
import { spawnSync } from "node:child_process";
import { findCli } from "./find_cli.mjs";

const cli = findCli();
if (!cli) { console.error("effectcraft-cli not found: install EffectCraft (mcp/effectcraft's README), or set EFFECTCRAFT_CLI"); process.exit(1); }
const filter = process.argv[2];
const args = filter ? ["commands", "--empty", "--filter", filter, "--schemas", "--json"] : ["info", "--empty", "--json"];
const r = spawnSync(cli, args, { encoding: "utf8", maxBuffer: 1 << 28 });
if (r.status !== 0) { console.error(r.stderr.trim()); process.exit(r.status || 1); }
if (filter) { console.log(r.stdout.trim()); process.exit(0); }
const info = JSON.parse(r.stdout);
console.log(`effectcraft-cli ${info.version} (${cli})`);
console.log(`${info.commands} commands, ${info.effects} effects, renderer: ${info.project?.renderer?.active || "?"}${info.project?.renderer?.why ? ` (${info.project.renderer.why})` : ""}`);
