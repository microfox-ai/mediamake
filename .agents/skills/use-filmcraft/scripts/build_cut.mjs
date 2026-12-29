#!/usr/bin/env node
// Build a FilmCraft project from a cut spec, through FilmCraft's own MCP server (filmcraft-cli mcp),
// so every step can use the ids the step before it returned.
//
//   node build_cut.mjs <cut.json> [--cli <path to filmcraft-cli>] [--draft] [--replace] [--no-export]
//
//   --draft      write the project and the export into drafts/ beside the spec, over the last draft:
//                for passes nobody has seen yet. Without it nothing is ever written over.
//   --replace    write over the named project and export (only when the user asked for that)
//   --no-export  build and save the project only
//
// The spec (paths absolute or relative to the spec file; times in seconds):
// {
//   "project": "rough-cut-1.fcproj",           // the file written
//   "projectName": "Rough cut",                // the project's name inside FilmCraft (default: the file's name)
//   "sequence": { "name": "Short", "width": 720, "height": 1280, "fps": 30 },
//   "length": 15,                              // optional: the cut's wanted length; a warning when the cut differs
//   "shots": [                                 // back to back on V1, picture only
//     { "file": "a.mp4", "in": 1.0, "seconds": 4 },          // a length in seconds is snapped to the nearest frame
//     { "file": "b.mp4", "in": 2.0, "frames": 113 },         // or given in frames: exact
//     { "file": "c.mp4", "in": 0.5, "seconds": 3.5, "focusY": 0.3 },   // keep this part of the source in frame
//     { "file": "d.mp4", "in": 0.0, "seconds": 3.5, "position": [640, 900] } // or the picture's centre, in sequence pixels
//   ],
//   "frame": "fill",                           // fill (cover, crops the overflow; default) | fit (whole picture) | none
//                                              // focusY / focusX: 0 = the source's top / left edge, 1 = its bottom /
//                                              // right, 0.5 = its middle; the crop moves there, never past an edge
//   "transition": { "effect": "Cross Dissolve", "frames": 12 },     // on every cut (optional)
//   "fadeInFrames": 30, "fadeOutFrames": 40,   // Dip to Black at the head and tail: half of it is black,
//                                              // half is the fade, so 30 gives a 15-frame fade
//   "look": "Golden Dusk",                     // a colour grading preset (lumetri.presets), optional
//   "title": { "text": "…", "at": 0.5, "seconds": 3, "fadeIn": 0.6, "fadeOut": 0.6,
//              "size": 72, "font": "Inter", "fontStyle": "Bold", "y": 300, "color": "#ffffff" },
//   "lowerThird": { "template": "Lower Third – Slab", "values": { "Name": "…", "Role": "…" }, "at": 1 },
//   "music": { "file": "song.flac", "in": 20, "gainDb": -6, "fadeInFrames": 30, "fadeOutFrames": 45 },
//   "voice": [ { "file": "line1.mp3", "at": 2, "in": 0, "seconds": 6 } ],  // on A2; the music ducks under it
//   "duckDb": -12,
//   "captions": "captions.srt"  |  [ { "text": "…", "at": 0.5, "seconds": 3 } ],
//   "captionStyle": { "font": "Inter", "fontStyle": "Bold", "size": 44, "anchor": "bottom", "margin": 0.12 },
//   "markers": [ { "at": 4, "name": "Shot 2", "color": "Mango" } ],
//   "export": { "path": "rough-cut-1.mp4", "crf": 26, "lufs": -14, "burnCaptions": true, "captionSidecar": "srt" }
// }
//
// Writes the project, <project>.steps.json (every call and its answer) and, unless --no-export, the
// export. Prints a summary as JSON, with "warnings" for anything that differs from the spec. Check the
// export with check_render.mjs.
import { spawn, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, resolve, isAbsolute, join, basename } from "node:path";
import { homedir } from "node:os";

const argv = process.argv.slice(2);
const USAGE = "usage: node build_cut.mjs <cut.json> [--cli <filmcraft-cli>] [--draft] [--replace] [--no-export]";
if (!argv[0] || argv[0].startsWith("-")) { console.error(USAGE); process.exit(2); }
const specPath = resolve(argv[0]);
const opt = (n) => { const i = argv.indexOf(n); return i > 0 ? argv[i + 1] : undefined; };
const DRAFT = argv.includes("--draft");
const REPLACE = argv.includes("--replace") || DRAFT;
const spec = JSON.parse(readFileSync(specPath, "utf8"));
const base = dirname(specPath);
const abs = (p) => (p == null ? p : (isAbsolute(p) ? p : resolve(base, p)).replace(/\\/g, "/"));
// A draft goes to drafts/ beside the spec, under the same file name.
const out = (p) => { const a = abs(p); return DRAFT ? join(base, "drafts", basename(a)).replace(/\\/g, "/") : a; };
const TK = 254016000000;
const warnings = [];

function findCli() {
  const cands = [opt("--cli"), process.env.FILMCRAFT_CLI];
  const la = process.env.LOCALAPPDATA, pf = process.env.ProgramFiles;
  if (process.platform === "win32") {
    if (la) cands.push(join(la, "Programs", "ArtCraft", "FilmCraft", "filmcraft-cli.exe"));
    if (pf) cands.push(join(pf, "ArtCraft", "FilmCraft", "filmcraft-cli.exe"));
  } else {
    cands.push(join(homedir(), ".local", "bin", "filmcraft-cli"), "/Applications/FilmCraft.app/Contents/MacOS/filmcraft-cli", "/usr/bin/filmcraft-cli", "/usr/local/bin/filmcraft-cli");
  }
  for (const c of cands) if (c && existsSync(c)) return c;
  return "filmcraft-cli"; // last try: the PATH
}

const projectPath = out(spec.project || "cut.fcproj");
if (DRAFT) mkdirSync(join(base, "drafts"), { recursive: true });
if (existsSync(projectPath) && !REPLACE) {
  console.error(`${projectPath} exists: earlier versions stay. Name a new one (cut-2.fcproj), or pass --draft for a pass nobody has seen.`);
  process.exit(2);
}
for (const s of spec.shots || []) if (!existsSync(abs(s.file))) { console.error(`missing shot: ${abs(s.file)}`); process.exit(2); }

const cli = findCli();
// The source's frame size, for framing (filmcraft-cli probe answers it).
const dims = new Map();
function sourceSize(file) {
  if (!dims.has(file)) {
    const r = spawnSync(cli, ["probe", file], { encoding: "utf8" });
    let v = null; try { v = JSON.parse(r.stdout).video; } catch { /* no video */ }
    dims.set(file, v ? { w: v.width * ((v.par?.[0] ?? 1) / (v.par?.[1] ?? 1)), h: v.height } : null);
  }
  return dims.get(file);
}

// --- a minimal MCP stdio client ---
const child = spawn(cli, ["mcp"], { stdio: ["pipe", "pipe", "pipe"] });
child.on("error", (e) => { console.error(`could not start ${cli} (${e.code}): install FilmCraft or pass --cli`); process.exit(2); });
let buf = "", nextId = 0; const pending = new Map(); let stderr = "";
child.stderr.on("data", (d) => (stderr += d));
child.stdout.on("data", (d) => {
  buf += d; let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
    if (!line) continue; let m; try { m = JSON.parse(line); } catch { continue; }
    if (m.id != null && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  }
});
const rpc = (method, params) => new Promise((res) => { const id = ++nextId; pending.set(id, res); child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n"); });
const steps = [];
async function tool(name, args) {
  const r = await rpc("tools/call", { name, arguments: args });
  const res = r.result || {}; let text = "";
  for (const c of res.content || []) if (c.type === "text") text += c.text;
  let json = null; try { json = JSON.parse(text); } catch { /* text */ }
  const ok = !r.error && !res.isError;
  steps.push({ tool: name, args, ok, result: json ?? (r.error ? r.error : text.slice(0, 2000)) });
  if (!ok) throw new Error(`${name} ${args.id ?? ""} failed: ${r.error ? JSON.stringify(r.error) : text}`);
  return json;
}
const run = (id, params = {}) => tool("command_run", { id, params });

const summary = { cli, project: projectPath, draft: DRAFT || undefined };
try {
  await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "build_cut", version: "0.1.0" } });
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");

  const sq = { name: "Sequence", width: 1920, height: 1080, fps: 30, ...(spec.sequence || {}) };
  const fps = sq.fps;
  const W = sq.width, H = sq.height;
  await run("file.newProject", { name: spec.projectName || basename(projectPath).replace(/\.fcproj$/i, "") });
  await run("file.newSequence", { name: sq.name, width: W, height: H, fps, video: 3, audio: 3 });

  const shots = spec.shots || [];
  const voices = spec.voice || [];
  const paths = [...shots.map((s) => abs(s.file)), ...(spec.music ? [abs(spec.music.file)] : []), ...voices.map((v) => abs(v.file))];
  const imp = await tool("media_import", { paths });
  if (imp.errors?.length) throw new Error("import: " + JSON.stringify(imp.errors));
  const items = imp.items;

  // Lengths go in whole frames: a length in seconds is snapped to the nearest frame (the engine floors it).
  const framesOf = (s, i) => {
    if (s.frames != null) return Math.round(s.frames);
    if (s.seconds == null) return null;
    const exact = s.seconds * fps, n = Math.max(1, Math.round(exact));
    if (Math.abs(exact - n) > 0.01) warnings.push(`shot ${i + 1}: ${s.seconds} s is ${exact.toFixed(2)} frames at ${fps} fps; placed ${n} frames (${(n / fps).toFixed(3)} s)`);
    return n;
  };
  let f = 0; const v = [];
  for (let i = 0; i < shots.length; i++) {
    const s = shots[i];
    const p = { item: items[i], track: "V1", frame: f, insert: false, audio: !!s.audio, sourceIn: { seconds: s.in ?? 0 } };
    const n = framesOf(s, i);
    if (n) p.duration = { frame: n };
    const r = await run("timeline.place", p);
    v.push(r.clips[0]);
    const seq = await tool("sequence_inspect", {});
    const c = seq.video[0].items.find((x) => x.clip === r.clips[0]);
    if (n && c.durationFrames !== n) warnings.push(`shot ${i + 1}: asked for ${n} frames, got ${c.durationFrames} (the source ends sooner)`);
    f = c.endFrame;
  }
  summary.frames = f;
  summary.seconds = Number((f / fps).toFixed(3));
  if (spec.length != null) {
    const want = Math.round(spec.length * fps);
    if (want !== f) warnings.push(`the cut is ${f} frames (${(f / fps).toFixed(3)} s), not the ${want} frames (${spec.length} s) asked for`);
  }

  // Fill or fit, then framing: where in the source the crop sits.
  let scales = {};
  if (v.length && spec.frame !== "none") {
    const r = await run(spec.frame === "fit" ? "clip.fitToFrame" : "clip.fillFrame", { clips: v });
    for (const c of r.clips || []) scales[c.clip] = c.scale;
  }
  for (let i = 0; i < shots.length; i++) {
    const s = shots[i];
    let pos = s.position ? [...s.position] : null;
    if (!pos && (s.focusX != null || s.focusY != null)) {
      const d = sourceSize(abs(s.file)); const sc = (scales[v[i]] ?? 100) / 100;
      if (!d) { warnings.push(`shot ${i + 1}: no picture size to frame from`); continue; }
      const sw = d.w * sc, sh = d.h * sc;               // the picture's shown size
      pos = [W / 2, H / 2];                             // the source's centre sits at the frame's centre
      const axis = (fr, shown, size, k, name) => {
        if (fr == null) return;
        if (shown <= size + 0.5) { warnings.push(`shot ${i + 1}: ${name} has no effect, the picture fits the frame that way`); return; }
        const want = size / 2 + (0.5 - fr) * shown;     // put the source's fraction fr at the frame's centre
        pos[k] = Math.min(shown / 2, Math.max(size - shown / 2, want)); // never past an edge
      };
      axis(s.focusX, sw, W, 0, "focusX");
      axis(s.focusY, sh, H, 1, "focusY");
    }
    if (pos) await run("effects.setParam", { clip: v[i], effect: "motion", param: "position", value: pos.map((x) => Math.round(x * 10) / 10) });
  }

  if (spec.transition && v.length > 1) for (let i = 0; i < v.length - 1; i++) await run("sequence.applyVideoTransition", { clip: v[i], effect: spec.transition.effect || "Cross Dissolve", frames: spec.transition.frames || 12, edge: "out", align: "center" });
  if (spec.fadeInFrames && v.length) await run("sequence.applyVideoTransition", { clip: v[0], effect: "Dip to Black", frames: spec.fadeInFrames, edge: "in", align: "start" });
  if (spec.fadeOutFrames && v.length) await run("sequence.applyVideoTransition", { clip: v[v.length - 1], effect: "Dip to Black", frames: spec.fadeOutFrames, edge: "out", align: "end" });
  if (spec.look && v.length) await run("lumetri.applyPreset", { name: spec.look, clips: v });

  if (spec.title) {
    const ti = spec.title;
    const at = ti.at || 0, len = ti.seconds || 3;
    const r = await run("graphics.newText", { text: ti.text, position: [Math.round(W / 2), ti.y ?? Math.round(H * 0.25)], size: ti.size || Math.round(W / 10), font: ti.font, fontStyle: ti.fontStyle, seconds: len, time: Math.round(at * TK), track: 1 });
    await run("graphics.set", { clip: r.clip, props: { align: "center", fill_color: ti.color || "#ffffff", shadow: ti.shadow ?? true } });
    // Fades: opacity keyframes at timeline times (`time` and `keyframe` sit beside `props`).
    const key = (t, o) => run("graphics.set", { clip: r.clip, props: { opacity: o }, time: Math.round(t * TK), keyframe: true });
    if (ti.fadeIn) { await key(at, 0); await key(at + ti.fadeIn, 100); }
    if (ti.fadeOut) { if (!ti.fadeIn) await key(at, 100); await key(at + len - ti.fadeOut, 100); await key(at + len, 0); }
  }
  if (spec.lowerThird) {
    const lt = spec.lowerThird;
    await run("graphics.template.apply", { template: lt.template || "Lower Third – Slab", values: lt.values || {}, time: Math.round((lt.at || 0) * TK), track: 2 });
  }

  let music = null;
  if (spec.music) {
    const m = spec.music;
    const p = { item: items[shots.length], track: "A1", frame: 0, insert: false, sourceIn: { seconds: m.in ?? 0 } };
    p.duration = m.seconds != null ? { frame: Math.round(m.seconds * fps) } : { frame: f };
    const r = await run("timeline.place", p);
    music = r.clips[0];
    if (m.gainDb != null) await run("clip.audioGain", { clips: [music], mode: "set", db: m.gainDb });
    if (m.fadeInFrames) await run("sequence.applyAudioTransition", { clip: music, effect: "Constant Power", frames: m.fadeInFrames, edge: "in", align: "start" });
    if (m.fadeOutFrames) await run("sequence.applyAudioTransition", { clip: music, effect: "Constant Power", frames: m.fadeOutFrames, edge: "out", align: "end" });
  }
  const vc = [];
  for (let i = 0; i < voices.length; i++) {
    const vo = voices[i];
    const p = { item: items[shots.length + (spec.music ? 1 : 0) + i], track: "A2", frame: Math.round((vo.at ?? 0) * fps), insert: false, sourceIn: { seconds: vo.in ?? 0 } };
    if (vo.seconds) p.duration = { frame: Math.round(vo.seconds * fps) };
    vc.push((await run("timeline.place", p)).clips[0]);
  }
  if (vc.length) {
    await run("essentialSound.setType", { clips: vc, type: "dialogue" });
    if (music) {
      await run("essentialSound.setType", { clips: [music], type: "music" });
      if (spec.duckDb != null) await run("essentialSound.set", { clips: [music], key: "ducking.reduceDb", value: spec.duckDb });
      summary.ducking = (await run("essentialSound.generateDucking", { clips: [music] })).clips?.[0]?.keyframes?.length ?? 0;
    }
  }

  if (spec.captions) {
    if (typeof spec.captions === "string") await run("captions.import", { path: abs(spec.captions), name: "Captions" });
    else {
      await run("captions.newTrack", { format: "Subtitle", name: "Captions" });
      for (const c of spec.captions) await run("captions.add", { track: "C1", text: c.text, seconds: c.at, durationSeconds: c.seconds || 3 });
    }
    await run("captions.setStyle", { track: "C1", font: "Inter", fontStyle: "Bold", size: Math.round(H / 29), color: "#ffffff", background: true, backgroundColor: "#00000099", align: "center", anchor: "bottom", margin: 0.12, ...(spec.captionStyle || {}) });
  }
  for (const mk of spec.markers || []) await run("markers.add", { target: "program", time: Math.round(mk.at * TK), name: mk.name, comment: mk.comment, color: mk.color });

  await run("file.saveAs", { path: projectPath });
  const seq = await tool("sequence_inspect", {});
  summary.durationFrames = seq.durationFrames;
  summary.clips = { video: seq.video.map((x) => x.items.length), audio: seq.audio.map((x) => x.items.length) };

  if (spec.export && !argv.includes("--no-export")) {
    const e = spec.export;
    const p = { path: out(e.path), range: "entire", wait: true };
    if (e.preset) p.preset = e.preset; else p.format = e.format || "h264";
    if (e.crf != null) { p.bitrateMode = "crf"; p.crf = e.crf; }
    if (e.bitrateKbps) { p.bitrateMode = "vbr1Pass"; p.bitrateKbps = e.bitrateKbps; }
    if (e.width) { p.width = e.width; p.height = e.height; }
    if (e.lufs != null) p.loudnessLufs = e.lufs;
    if (e.burnCaptions) p.burnCaptions = true;
    if (e.captionSidecar) p.captionSidecar = e.captionSidecar;
    if (existsSync(p.path) && !REPLACE) throw new Error(`${p.path} exists: earlier versions stay. Name a new one, or pass --draft for a pass nobody has seen.`);
    const r = await run("file.exportMedia", p);
    summary.export = { path: p.path, ...(r.result || {}), offlineMedia: r.offlineMedia };
    for (const w of r.warnings || []) warnings.push(`export: ${w}`);
  }
  summary.ok = true;
} catch (e) {
  summary.ok = false; summary.error = String(e.message || e);
} finally {
  if (warnings.length) summary.warnings = warnings;
  writeFileSync(projectPath.replace(/\.fcproj$/i, "") + ".steps.json", JSON.stringify(steps, null, 2));
  if (stderr.trim()) summary.stderr = stderr.slice(0, 2000);
  console.log(JSON.stringify(summary, null, 2));
  child.stdin.end();
  setTimeout(() => { child.kill(); process.exit(summary.ok ? 0 : 1); }, 300);
}
