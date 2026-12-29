#!/usr/bin/env node
// Check an EffectCraft render by measuring it: streams, size, rate, length, frame count, alpha, audio,
// and an optional contact sheet over a checkerboard (so transparency shows) to look at.
//
//   node check_render.mjs <file | folder of a PNG/TIFF/EXR sequence | pattern like out_%05d.png>
//        [--expect-alpha] [--expect-clear-ends] [--expect-size 1280x720] [--expect-fps 30]
//        [--expect-seconds 5] [--sheet sheet.jpg] [--times 0,1,2.5] [--crop x,y,w,h] [--cell 480] [--json]
//
// Needs ffmpeg and ffprobe on the PATH. Exit 0 when every --expect holds, 1 when one fails, 2 on usage.
// Alpha is measured, not read from the header: every frame's alpha plane is decoded and read pixel by
// pixel (min, max, mean, and which frames are clear). A frame counts as clear when no pixel's alpha is
// above 2 of 255: WebM's lossy alpha leaves faint 1s in frames that were empty. WebM keeps its alpha in
// a side stream that only the libvpx decoder reads, so a .webm is decoded with libvpx-vp9 (or libvpx).
// --expect-clear-ends: the first and the last frame are clear (an overlay that comes on and goes off).
// --crop x,y,w,h: the sheet shows only that part of each frame (source pixels), so small graphics are
// big enough to read; --cell sets each picture's width in the sheet (480 by default).
import { spawn, spawnSync } from "node:child_process";
import { existsSync, statSync, readdirSync } from "node:fs";
import { join, extname, basename } from "node:path";

const args = process.argv.slice(2);
if (!args.length || args.includes("-h") || args.includes("--help")) {
  console.log("usage: node check_render.mjs <file|sequence folder|pattern> [--expect-alpha] [--expect-clear-ends] [--expect-size WxH] [--expect-fps N] [--expect-seconds S] [--sheet out.jpg] [--times a,b,c] [--crop x,y,w,h] [--cell px] [--json]");
  process.exit(2);
}
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const flag = (name) => args.includes(name);
const target = args[0];

function run(cmd, a) {
  const r = spawnSync(cmd, a, { encoding: "utf8", maxBuffer: 1 << 28 });
  if (r.error) { console.error(`${cmd} not found: install ffmpeg (mm doctor checks it)`); process.exit(2); }
  return r;
}

// Resolve the input: a file, a folder holding one numbered sequence, or an ffmpeg pattern.
let input = target, seqRate = Number(opt("--expect-fps") || 30), isSeq = false, seqFrames = 0;
const inputArgs = [];
if (existsSync(target) && statSync(target).isDirectory()) {
  const files = readdirSync(target).filter((f) => /\d+\.(png|tif|tiff|exr|jpg|jpeg|tga)$/i.test(f)).sort();
  if (!files.length) { console.error("no numbered frames in " + target); process.exit(2); }
  const m = files[0].match(/^(.*?)(\d+)(\.\w+)$/);
  input = join(target, `${m[1]}%0${m[2].length}d${m[3]}`);
  inputArgs.push("-framerate", String(seqRate), "-start_number", String(Number(m[2])));
  isSeq = true; seqFrames = files.length;
} else if (/%0?\d*d/.test(target)) {
  inputArgs.push("-framerate", String(seqRate));
  isSeq = true;
} else if (!existsSync(target)) {
  console.error("not found: " + target); process.exit(2);
}

const probe = run("ffprobe", ["-v", "error", ...inputArgs, "-show_entries",
  "stream=index,codec_type,codec_name,profile,width,height,pix_fmt,r_frame_rate,nb_frames,sample_rate,channels:stream_tags=alpha_mode:format=duration,size",
  "-of", "json", input]);
if (probe.status !== 0) { console.error(probe.stderr.trim()); process.exit(1); }
const info = JSON.parse(probe.stdout);
const v = (info.streams || []).find((s) => s.codec_type === "video");
const a = (info.streams || []).find((s) => s.codec_type === "audio");
if (!v) { console.error("no video stream"); process.exit(1); }
const [rn, rd] = (v.r_frame_rate || "0/1").split("/").map(Number);
const fps = rd ? rn / rd : 0;
const duration = isSeq ? (seqFrames || Number(v.nb_frames) || 0) / seqRate : Number(info.format?.duration || 0);
const ext = extname(isSeq ? input : target).toLowerCase();
// One picture (a PNG from render-frame): no rate or length to speak of.
const isStill = !isSeq && /^\.(png|jpe?g|tiff?|exr|tga|bmp|webp)$/.test(ext);
const decoder = ext === ".webm" ? (v.codec_name === "vp8" ? ["-c:v", "libvpx"] : v.codec_name === "vp9" ? ["-c:v", "libvpx-vp9"] : []) : [];

// Frame count (decoded), for movies whose header has none.
let frames = isSeq ? seqFrames || Number(v.nb_frames) || 0 : isStill ? 1 : Number(v.nb_frames) || 0;
if (!frames) {
  const c = run("ffprobe", ["-v", "error", ...decoder, "-count_frames", "-select_streams", "v:0", "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", input]);
  frames = Number((c.stdout || "").trim()) || 0;
}

// Alpha: decode every frame's alpha plane (8-bit gray, full size) and read it pixel by pixel, streaming.
const hasAlphaFormat = /a|rgba|bgra|argb|ya/.test(v.pix_fmt || "") || v.tags?.alpha_mode === "1";
const CLEAR = 2;
const perFrameMax = await new Promise((resolve) => {
  const p = spawn("ffmpeg", ["-v", "error", ...decoder, ...inputArgs, "-i", input, "-vf", "format=rgba,alphaextract",
    "-f", "rawvideo", "-pix_fmt", "gray", "-"]);
  p.on("error", () => { console.error("ffmpeg not found: install ffmpeg (mm doctor checks it)"); process.exit(2); });
  const size = v.width * v.height, maxes = [];
  let pos = 0, cur = 0, min = 255, sum = 0;
  p.stdout.on("data", (buf) => {
    for (let i = 0; i < buf.length; i++) {
      const x = buf[i];
      if (x > cur) cur = x;
      if (x < min) min = x;
      sum += x;
      if (++pos === size) { maxes.push(cur); pos = 0; cur = 0; }
    }
  });
  p.on("close", () => { maxes.min = min; maxes.sum = sum; resolve(maxes); });
});
let alpha = null;
if (perFrameMax.length) {
  const n = perFrameMax.length, max = Math.max(...perFrameMax);
  const clear = perFrameMax.map((m, i) => (m <= CLEAR ? i : -1)).filter((i) => i >= 0);
  // clear frames as ranges: 0, 147-149
  const ranges = [];
  for (const i of clear) { const r = ranges[ranges.length - 1]; if (r && r[1] === i - 1) r[1] = i; else ranges.push([i, i]); }
  alpha = { min: perFrameMax.min, max, meanOpacityPct: +(100 * perFrameMax.sum / (n * v.width * v.height * 255)).toFixed(1),
    clearFrames: clear.length, clearRanges: ranges.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)),
    firstFrameMax: perFrameMax[0], lastFrameMax: perFrameMax[n - 1], framesMeasured: n, real: perFrameMax.min < 255 };
}

const out = {
  file: target, codec: v.codec_name, profile: v.profile, pixFmt: v.pix_fmt, alphaTag: v.tags?.alpha_mode,
  width: v.width, height: v.height, still: isStill || undefined, fps: isStill ? undefined : +fps.toFixed(3),
  seconds: isStill ? undefined : +duration.toFixed(3), frames,
  audio: a ? { codec: a.codec_name, sampleRate: Number(a.sample_rate), channels: a.channels } : null,
  alpha, bytes: Number(info.format?.size || 0) || undefined,
};

// Expectations.
const fails = [];
if (flag("--expect-alpha") && !(alpha && alpha.real)) fails.push(`expected transparency, found ${alpha ? "a fully opaque picture" : "no alpha"}${hasAlphaFormat ? " (the format can carry alpha: was the item rendered with channels rgba?)" : ` (${v.pix_fmt} has no alpha channel)`}`);
if (flag("--expect-clear-ends")) {
  if (!alpha || !alpha.real) fails.push("expected clear first and last frames, found no transparency");
  else {
    if (alpha.firstFrameMax > CLEAR) fails.push(`the first frame is not clear (alpha up to ${alpha.firstFrameMax}): something shows before the graphic comes on`);
    if (alpha.lastFrameMax > CLEAR) fails.push(`the last frame is not clear (alpha up to ${alpha.lastFrameMax}): something stays on screen at the end`);
  }
}
const es = opt("--expect-size");
if (es) { const [w, h] = es.split("x").map(Number); if (w !== v.width || h !== v.height) fails.push(`expected ${es}, found ${v.width}x${v.height}`); }
const ef = opt("--expect-fps");
if (ef && !isSeq && !isStill && Math.abs(Number(ef) - fps) > 0.01) fails.push(`expected ${ef} fps, found ${fps.toFixed(3)}`);
const ed = opt("--expect-seconds");
if (ed && !isStill && Math.abs(Number(ed) - duration) > 1 / (fps || 30) + 0.001) fails.push(`expected ${ed} s, found ${duration.toFixed(3)} s`);
out.fails = fails;

// Contact sheet over a checkerboard.
const sheet = opt("--sheet");
if (sheet) {
  const times = (opt("--times") || "").split(",").filter(Boolean).map(Number);
  const ts = isStill ? [0] : times.length ? times : [0.1, 0.3, 0.5, 0.7, 0.9].map((f) => f * duration);
  const cols = Math.min(ts.length, 3), rows = Math.ceil(ts.length / cols);
  const crop = (opt("--crop") || "").split(",").filter(Boolean).map(Number);
  const [cx, cy, cwSrc, chSrc] = crop.length === 4 ? crop : [0, 0, v.width, v.height];
  const cw = Number(opt("--cell") || 480), ch = Math.max(2, Math.round(cw * chSrc / cwSrc / 2) * 2);
  const cropF = crop.length === 4 ? `crop=${cwSrc}:${chSrc}:${cx}:${cy},` : "";
  // Pick frames by number (robust for movies and sequences alike), then lay each over a checkerboard
  // drawn from a copy of the same frame, so the two always line up.
  const rate = isSeq ? seqRate : fps || 30;
  const total = frames || Math.round(duration * rate);
  const nums = [...new Set(ts.map((t) => Math.min(Math.max(0, Math.round(t * rate)), Math.max(0, total - 1))))];
  const sel = nums.map((n) => `eq(n\\,${n})`).join("+");
  const checker = "if(mod(floor(X/16)+floor(Y/16)\\,2)\\,205\\,150)";
  const fc = `[0:v]format=rgba,select='${sel}',${cropF}scale=${cw}:${ch},setsar=1,split[fg][cp];` +
    `[cp]geq=r='${checker}':g='${checker}':b='${checker}':a=255[bg];` +
    `[bg][fg]overlay=format=auto,tile=${cols}x${rows}:padding=4:color=black`;
  const r = run("ffmpeg", ["-v", "error", "-y", ...decoder, ...inputArgs, "-i", input, "-filter_complex", fc, "-frames:v", "1", "-q:v", "3", sheet]);
  out.sheet = r.status === 0 ? sheet : `failed: ${r.stderr.trim().split("\n").pop()}`;
}

if (flag("--json")) console.log(JSON.stringify(out, null, 2));
else {
  console.log(`${basename(target)}: ${out.codec}${out.profile ? " " + out.profile : ""} ${out.pixFmt}${out.alphaTag ? " (alpha_mode " + out.alphaTag + ")" : ""}, ${out.width}x${out.height}, ${isStill ? "a still image" : `${out.fps} fps, ${out.seconds} s, ${out.frames} frames`}`);
  console.log(`  audio: ${a ? `${a.codec_name} ${a.sample_rate} Hz ${a.channels} ch` : "none"}`);
  console.log(`  alpha: ${alpha ? (alpha.real ? `yes: min ${alpha.min}, max ${alpha.max}, ${alpha.meanOpacityPct}% opaque on average` + (isStill ? "" : `, ${alpha.clearFrames} clear frame(s)${alpha.clearRanges.length ? ": " + alpha.clearRanges.slice(0, 6).join(", ") + (alpha.clearRanges.length > 6 ? ", …" : "") : ""}; first frame ${alpha.firstFrameMax <= CLEAR ? "clear" : "not clear"}, last frame ${alpha.lastFrameMax <= CLEAR ? "clear" : "not clear"}`) : "fully opaque (no transparency)") : "none"}`);
  if (out.sheet) console.log(`  sheet: ${out.sheet}`);
  for (const f of fails) console.log(`  FAIL: ${f}`);
}
process.exit(fails.length ? 1 : 0);
