#!/usr/bin/env node
// Run a use-effectcraft recipe: a step list (one engine command a line, as `effectcraft-cli run
// --commands` reads it) with comment lines and {{TOKENS}}, so one recipe builds any job of its kind.
//
//   node recipe.mjs <recipe.jsonl> --out=<folder> [--set NAME=value ...] [--name=<project name>]
//                   [--project=<an existing .ecproj to build on>]
//   node recipe.mjs <recipe.jsonl> --tokens       (list the tokens it needs and their defaults, and stop)
//
// Lines starting with # or // are comments. A "# default NAME=value" comment gives a token's default.
// {{out}} is the output folder (forward slashes); {{TOKEN|basename}} is the file name of a path token
// (an imported file's item name). Every other token must be set or have a default; a value is put in
// as written, so a string token sits inside quotes in the recipe and a number does not.
//
// It writes <out>/<name>.run.jsonl (the resolved steps) and <out>/<name>.ecproj (with --project, the
// steps run on a copy of that project, which is never written). Renders the recipe queues run in it.
// Then it checks the build: every expression in every comp the recipe made or changed, at its start,
// middle and end (`expr.errors`); a broken one fails the run (exit 1), since the app only switches it
// off. For each template the recipe exported it writes <template>.values.json with the template's
// current values and prints the full line that renders the next one. Empty .effectcraft-cleanup-*
// folders the renders leave in the output folder are removed.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmdirSync, existsSync } from "node:fs";
import { basename, resolve, dirname, join } from "node:path";
import { findCli } from "./find_cli.mjs";

const args = process.argv.slice(2);
const recipe = args.find((a) => !a.startsWith("--"));
const flag = (k) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
if (!recipe) { console.error("usage: node recipe.mjs <recipe.jsonl> --out=<folder> [--set NAME=value ...] [--project=<.ecproj>]"); process.exit(2); }

const TOKEN = /\{\{([A-Za-z_]\w*)(\|basename)?\}\}/g;
const text = readFileSync(recipe, "utf8");
const defaults = {};
for (const m of text.matchAll(/^\s*(?:#|\/\/)\s*default\s+([A-Za-z_]\w*)=(.*)$/gm)) defaults[m[1]] = m[2].trim();
const tokens = [...new Set([...text.replace(/^\s*(#|\/\/).*$/gm, "").matchAll(TOKEN)].map((m) => m[1]))];

if (args.includes("--tokens")) {
  for (const t of tokens) console.log(t === "out" ? "out            the output folder (--out=)" : `${t.padEnd(14)} ${t in defaults ? "default " + defaults[t] : "required"}`);
  process.exit(0);
}

const values = { ...defaults };
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--set" && args[i + 1]) { const s = args[++i]; const eq = s.indexOf("="); values[s.slice(0, eq)] = s.slice(eq + 1); }
  else if (args[i].startsWith("--set=")) { const s = args[i].slice(6); const eq = s.indexOf("="); values[s.slice(0, eq)] = s.slice(eq + 1); }
}
const out = flag("out");
if (!out) { console.error("--out=<folder> is required"); process.exit(2); }
mkdirSync(out, { recursive: true });
values.out = resolve(out).replace(/\\/g, "/");
const missing = tokens.filter((t) => !(t in values));
if (missing.length) { console.error(`set these first (--set NAME=value): ${missing.join(", ")}`); process.exit(2); }

// A string value is put inside JSON quotes: escape what JSON needs escaped.
const jsonSafe = (v) => v.replace(/\\/g, "/").replace(/"/g, '\\"');
const lines = text.split(/\r?\n/).filter((l) => l.trim() && !/^\s*(#|\/\/)/.test(l));
const resolved = lines.map((l) => l.replace(TOKEN, (_, t, filter) => {
  const v = String(values[t]);
  return jsonSafe(filter ? basename(v.replace(/\\/g, "/")) : v);
}));
const parsed = [];
for (const [i, l] of resolved.entries()) {
  try { parsed.push(JSON.parse(l)); } catch (e) { console.error(`step ${i} is not JSON after the tokens are put in: ${l}\n${e.message}`); process.exit(2); }
}
const name = flag("name") || basename(recipe).replace(/\.\w+$/, "");
const runFile = `${values.out}/${name}.run.jsonl`;
const project = `${values.out}/${name}.ecproj`;
const base = flag("project");
if (base && resolve(base) === resolve(project)) { console.error("--project is the file this run would save: give another --name"); process.exit(2); }
writeFileSync(runFile, resolved.join("\n") + "\n");

const cli = findCli();
if (!cli) { console.error("effectcraft-cli not found: install EffectCraft (mcp/effectcraft's README), or set EFFECTCRAFT_CLI"); process.exit(1); }
const exec = (a) => spawnSync(cli, a, { encoding: "utf8", maxBuffer: 1 << 28 });
const r = exec(["run", "--commands", runFile, ...(base ? ["--project", base] : ["--empty"]), "--save-as", project, "--json"]);

// What the CLI says on stderr: progress is dropped, warnings are shown.
let retire = 0;
for (const l of (r.stderr || "").split(/\r?\n/).filter((x) => x.trim() && !/^progress /.test(x))) {
  if (r.status !== 0) break;
  if (/Could not retire|\.effectcraft-cleanup/i.test(l)) retire++;
  else console.log(`warning: ${l.trim()}`);
}
if (retire) console.log(`note: the CLI warned ${retire}× "Could not retire …\\.effectcraft-cleanup-…: Access is denied": harmless, the empty scratch folders a render leaves (removed below)`);
if (r.status !== 0) {
  console.error((r.stdout + r.stderr).trim());
  console.error(`\nNothing was saved: a run that fails at a step writes no project. Fix the step and run again.`);
  process.exit(r.status || 1);
}
let result;
try { result = JSON.parse(r.stdout); } catch { console.log(r.stdout.trim()); process.exit(0); }
const steps = result.result || [];
for (const s of steps) {
  const res = s.result;
  if (s.command === "renderQueue.render") {
    for (const it of res?.items || []) console.log(`rendered ${it.compName} → ${it.last_output} (${it.status || "?"}, ${it.frames} frames)`);
    if (res?.failed) console.log(`FAILED items: ${res.failed}`);
  } else if (/export|saveFrame/i.test(s.command) && res?.path) {
    console.log(`${s.command} → ${res.path}${res.warnings?.length ? `\n  warnings: ${res.warnings.join("; ")}` : ""}`);
  }
}
console.log(`project: ${project}\nsteps:   ${runFile} (${steps.length} run)`);

// Empty folders the renders leave behind.
const outDirs = new Set([values.out]);
for (const s of parsed) if (s.command === "renderQueue.add" && s.params?.output) outDirs.add(dirname(s.params.output));
let removed = 0;
for (const d of outDirs) {
  if (!existsSync(d)) continue;
  for (const f of readdirSync(d)) {
    if (!f.startsWith(".effectcraft-cleanup-")) continue;
    try { rmdirSync(join(d, f)); removed++; } catch { /* not empty: leave it */ }
  }
}
if (removed) console.log(`removed ${removed} empty .effectcraft-cleanup-* folder(s)`);

// Check every expression: the comps the steps made, and the one they started in when built on a project.
const comps = new Map();
let active = null;
const asJson = (s) => { try { return JSON.parse(s); } catch { return null; } };
if (base) {
  const ac = asJson(exec(["info", base, "--json"]).stdout)?.activeComp;
  if (ac?.name) { active = ac.name; comps.set(ac.name, { duration: ac.duration, rate: ac.frameRate || 30, touched: false }); }
}
for (const s of parsed) {
  const p = s.params || {};
  if (s.command === "comp.new") { active = p.name || active; comps.set(active, { duration: Number(p.duration) || 10, rate: Number(p.frameRate) || 30, touched: false }); }
  else if (s.command === "comp.open" && p.comp) active = p.comp;
  if (/expression|prop\.|layer\.|essential\./i.test(s.command) && active && comps.has(active)) comps.get(active).touched = true;
}
const broken = new Map();
for (const [comp, c] of comps) {
  if (!c.touched) continue;
  for (const t of [0, c.duration / 2, Math.max(0, c.duration - 1 / c.rate)]) {
    const e = asJson(exec(["exec", "expr.errors", "--params", JSON.stringify({ comp, time: +t.toFixed(4) }), "--project", project, "--json"]).stdout);
    for (const err of (e?.result || e)?.errors || []) broken.set(`${comp} › ${err.layerName} › ${err.path}`, `${err.message} (at ${t.toFixed(2)} s)`);
  }
}
if (broken.size) {
  console.log(`\nFAILED: ${broken.size} broken expression(s). The app keeps a broken expression but ignores it, so the renders above show the keyed value instead:`);
  for (const [where, msg] of broken) console.log(`  ${where}: ${msg}`);
  console.log("Read one with: effectcraft-cli get <comp> <layer> <path> --time <s> <project> --json (its expressionError). Fix the step and run again.");
  process.exit(1);
}
console.log(`expressions: checked in ${[...comps.values()].filter((c) => c.touched).length} comp(s), none broken`);

// Templates: a values file with the current values, and the line that renders the next one.
const hex = (c) => "#" + c.slice(0, 3).map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("");
for (const s of parsed.filter((x) => x.command === "essential.exportTemplate")) {
  const tpl = s.params.path;
  const info = asJson(exec(["exec", "essential.templateInfo", "--params", JSON.stringify({ path: tpl }), "--empty", "--json"]).stdout);
  const controls = (info?.result || info)?.controls || [];
  const vals = {};
  for (const c of controls) vals[c.name] = Array.isArray(c.value) && c.type === "color" ? hex(c.value) : c.value;
  const vfile = tpl.replace(/\.ectemplate$/i, "") + ".values.json";
  writeFileSync(vfile, JSON.stringify(vals, null, 2) + "\n");
  const q = (p) => `"${p.replace(/\//g, process.platform === "win32" ? "\\" : "/")}"`;
  console.log(`\ntemplate: ${tpl}\n  controls: ${controls.map((c) => `${c.name} (${c.type})`).join(", ")}\n  values now: ${vfile}`);
  console.log(`  the next one (copy the values file, change it, render):\n  ${q(cli)} render --template ${q(tpl)} --values ${q(dirname(vfile) + "/<next>.values.json")} --out ${q(dirname(tpl) + "/<next>-4444.mov")} --format prores --prores 4444 --channels rgba`);
}
