#!/usr/bin/env node
// Check a FilmCraft export (or any video, audio or still) by measuring it, since Claude can't watch it.
//
//   node check_render.mjs <file> [--expect-seconds S] [--expect-size WxH] [--expect-fps N]
//        [--lufs N] [--true-peak N] [--sheet <out.jpg>] [--frames 1,4.5,10 --out-dir <dir>] [--json]
//
// Prints what the file is (streams, size, rate, length, bitrate), its loudness (integrated LUFS,
// true peak, range) when it has sound, black at the head and the tail (0.2 s or more) apart from black
// inside the cut, frozen stretches and silences, and a line
// per expectation with PASS or FAIL. Exits 1 when an expectation fails. Needs ffmpeg and ffprobe.
import { spawnSync } from "node:child_process";
import { mkdirSync, existsSync } from "node:fs";
import { join, basename, extname } from "node:path";

const argv = process.argv.slice(2);
if (!argv.length || argv[0] === "--help" || argv[0] === "-h") {
  console.log(readmeLine());
  process.exit(argv.length ? 0 : 2);
}
const file = argv[0];
const opt = (name) => { const i = argv.indexOf(name); return i > 0 ? argv[i + 1] : undefined; };
const flag = (name) => argv.includes(name);
if (!existsSync(file)) { console.error(`no such file: ${file}`); process.exit(2); }

function run(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (r.error) { console.error(`${cmd} could not start (${r.error.code}): install ffmpeg (mm doctor checks it)`); process.exit(2); }
  return r;
}

const probe = JSON.parse(run("ffprobe", ["-v", "error", "-show_format", "-show_streams", "-of", "json", file]).stdout || "{}");
const streams = probe.streams || [];
const v = streams.find((s) => s.codec_type === "video");
const a = streams.find((s) => s.codec_type === "audio");
const fmt = probe.format || {};
const still = v && (!fmt.duration || ["png", "mjpeg", "bmp", "tiff", "webp"].includes(v.codec_name) && !(Number(fmt.duration) > 0.1));
const rate = (r) => { if (!r || r === "0/0") return null; const [n, d] = r.split("/").map(Number); return d ? n / d : n; };

const out = {
  file,
  container: fmt.format_name,
  seconds: fmt.duration ? Number(Number(fmt.duration).toFixed(3)) : null,
  bytes: fmt.size ? Number(fmt.size) : null,
  kbps: fmt.bit_rate ? Math.round(Number(fmt.bit_rate) / 1000) : null,
  video: v ? { codec: v.codec_name, profile: v.profile, width: v.width, height: v.height, fps: rate(v.avg_frame_rate) ?? rate(v.r_frame_rate), pix_fmt: v.pix_fmt, frames: v.nb_frames ? Number(v.nb_frames) : null } : null,
  audio: a ? { codec: a.codec_name, sample_rate: Number(a.sample_rate), channels: a.channels } : null,
};

// Loudness, black, freeze and silence in one decode pass (skipped for stills).
if (!still && (v || a)) {
  const filters = [];
  const args = ["-hide_banner", "-nostats", "-i", file];
  if (v) args.push("-map", "0:v:0", "-vf", "blackdetect=d=0.2:pix_th=0.10,freezedetect=n=0.003:d=1", "-f", "null", "-");
  if (a) args.push("-map", "0:a:0", "-af", "ebur128=peak=true,silencedetect=n=-50dB:d=1", "-f", "null", "-");
  const err = run("ffmpeg", args).stderr || "";
  if (a) {
    const sum = err.slice(err.lastIndexOf("Summary:"));
    const num = (re) => { const m = sum.match(re); return m ? Number(m[1]) : null; };
    out.loudness = { lufs: num(/I:\s+(-?[\d.]+) LUFS/), true_peak_db: num(/Peak:\s+(-?[\d.]+) dBFS/), lra: num(/LRA:\s+(-?[\d.]+) LU/) };
    out.silences = [...err.matchAll(/silence_start: (-?[\d.]+)[\s\S]*?silence_end: (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
  }
  if (v) {
    const black = [...err.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    // Black at the very start or end (a dip, a fade) is reported apart from black inside the cut (a gap).
    const edge = 1.5 / ((v && (rate(v.avg_frame_rate) ?? rate(v.r_frame_rate))) || 30);
    const end = Number(v.duration) || Number(fmt.duration) || Infinity; // the picture's end, not the sound's
    out.black_head = black.find(([s]) => s <= edge) || null;
    out.black_tail = black.find(([s, e]) => e >= end - edge && !(s <= edge)) || null;
    out.black = black.filter((b) => b !== out.black_head && b !== out.black_tail);
    const fs = [...err.matchAll(/freeze_start: ([\d.]+)/g)].map((m) => Number(m[1]));
    const fe = [...err.matchAll(/freeze_end: ([\d.]+)/g)].map((m) => Number(m[1]));
    out.frozen = fs.map((s, i) => [s, fe[i] ?? out.seconds]);
  }
}

// Expectations.
const checks = [];
const want = (name, ok, got) => checks.push({ name, ok, got });
const es = opt("--expect-seconds");
if (es != null) {
  const frame = out.video?.fps ? 1.5 / out.video.fps : 0.05;
  want(`length ${es} s`, out.seconds != null && Math.abs(out.seconds - Number(es)) <= Math.max(frame, 0.05), out.seconds);
}
const esz = opt("--expect-size");
if (esz) want(`size ${esz}`, out.video && `${out.video.width}x${out.video.height}` === esz, out.video && `${out.video.width}x${out.video.height}`);
const efps = opt("--expect-fps");
if (efps) want(`fps ${efps}`, out.video && Math.abs(out.video.fps - Number(efps)) < 0.01, out.video?.fps);
const elufs = opt("--lufs");
if (elufs) want(`loudness ${elufs} LUFS ±1`, out.loudness?.lufs != null && Math.abs(out.loudness.lufs - Number(elufs)) <= 1, out.loudness?.lufs);
const etp = opt("--true-peak");
if (etp) want(`true peak ≤ ${etp} dBTP`, out.loudness?.true_peak_db != null && out.loudness.true_peak_db <= Number(etp), out.loudness?.true_peak_db);
if (out.loudness?.true_peak_db != null) want("not clipped (true peak under 0)", out.loudness.true_peak_db < 0, out.loudness.true_peak_db);
if (a && out.seconds && out.silences) {
  const quiet = out.silences.reduce((t, [s, e]) => t + (e - s), 0);
  want("has sound (not silent almost throughout)", quiet < out.seconds * 0.9, `${quiet.toFixed(1)} s silent of ${out.seconds}`);
}
if (out.black && out.seconds) want("no black stretch inside the cut (head and tail black are listed apart)", out.black.length === 0, out.black);
if (out.frozen?.length) want("no frozen stretch over 1 s", false, out.frozen);
out.checks = checks;

// A contact sheet: one frame every N seconds, 10 a row.
const sheet = opt("--sheet");
if (sheet && v && !still) {
  const n = Math.min(40, Math.max(4, Math.round(out.seconds || 4)));
  const every = (out.seconds || 1) / n;
  const rows = Math.ceil(n / 10);
  run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", file, "-vf", `fps=1/${every.toFixed(4)},scale=200:-1,tile=10x${rows}`, "-frames:v", "1", sheet]);
  out.sheet = existsSync(sheet) ? sheet : null;
}
const frames = opt("--frames");
if (frames && v) {
  const dir = opt("--out-dir") || ".";
  mkdirSync(dir, { recursive: true });
  out.frames = [];
  for (const t of frames.split(",").map(Number)) {
    const p = join(dir, `${basename(file, extname(file))}-${t}s.png`);
    run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-ss", String(t), "-i", file, "-frames:v", "1", p]);
    if (existsSync(p)) out.frames.push(p);
  }
}

if (flag("--json")) console.log(JSON.stringify(out, null, 2));
else {
  const vv = out.video, aa = out.audio, l = out.loudness;
  console.log(`${file}`);
  console.log(`  ${out.container}, ${out.seconds ?? "-"} s, ${out.bytes ? (out.bytes / 1e6).toFixed(1) + " MB" : "-"}, ${out.kbps ?? "-"} kbps`);
  if (vv) console.log(`  video ${vv.codec}${vv.profile ? " " + vv.profile : ""} ${vv.width}x${vv.height} ${vv.fps ? vv.fps.toFixed(3) + " fps" : ""} ${vv.pix_fmt ?? ""}`);
  if (aa) console.log(`  audio ${aa.codec} ${aa.sample_rate} Hz ${aa.channels} ch`);
  if (l) console.log(`  loudness ${l.lufs} LUFS, true peak ${l.true_peak_db ?? "-inf"} dBTP, range ${l.lra} LU`);
  if (out.black_head) console.log(`  black at the head: ${out.black_head[0]}-${out.black_head[1]} s`);
  if (out.black_tail) console.log(`  black at the tail: ${out.black_tail[0]}-${out.black_tail[1]} s`);
  if (out.black?.length) console.log(`  black inside the cut: ${out.black.map(([s, e]) => `${s}-${e}`).join(", ")}`);
  if (out.frozen?.length) console.log(`  frozen: ${out.frozen.map(([s, e]) => `${s}-${e}`).join(", ")}`);
  if (out.silences?.length) console.log(`  silent: ${out.silences.map(([s, e]) => `${s}-${e}`).join(", ")}`);
  for (const c of checks) console.log(`  ${c.ok ? "PASS" : "FAIL"} ${c.name}${c.ok ? "" : ` (got ${JSON.stringify(c.got)})`}`);
  if (out.sheet) console.log(`  sheet ${out.sheet}`);
  for (const f of out.frames || []) console.log(`  frame ${f}`);
}
process.exit(checks.some((c) => !c.ok) ? 1 : 0);

function readmeLine() {
  return "node check_render.mjs <file> [--expect-seconds S] [--expect-size WxH] [--expect-fps N] [--lufs N] [--true-peak N] [--sheet out.jpg] [--frames 1,4.5 --out-dir dir] [--json]";
}
