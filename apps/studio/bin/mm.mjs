#!/usr/bin/env node
/**
 * mm: MediaMake's command. Runs the studio's scripts (apps/studio/package.json) from any folder:
 * `mm render <slug>` is `npm run render-project -w studio -- <slug>`.
 *
 *   mm help                 every command
 *   mm <command> [args…]    a studio script; paths you type are relative to the folder you are in
 *   mm where                the studio folder (apps/studio in this checkout)
 *   mm workspace            where your work is: projects, renders, brand kits, notes… (scripts/workspace.ts)
 *   mm link [--dir=<bin>]   puts `mm` on your PATH (in npm's global bin folder), once per machine
 *   mm login | logout       signs this computer in to MediaMake through the browser (tools/login.mjs): mm items, usage and sync use it
 *
 * Without the link, run it from the repo as `npm run mm -- <command> [args…]`.
 * Your work out of the checkout, into ~/MediaMake (and, after the rename, out of apps/lyrics_videos):
 * `mm migrate` (a dry run), then `mm migrate --yes`.
 *
 * Before a command it builds the studio's generated files when they are missing or their sources
 * changed (the mediamake presets, scripts/generated.mjs): git ignores them, so a pull never conflicts.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NOT_WORK, STUDIO_FOLDERS, withWork, workspaceSetting } from '../../../tools/workspace.mjs';
import { ensurePresets } from '../scripts/generated.mjs';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO = path.resolve(APP, '..', '..');
const SELF = path.join(APP, 'bin', 'mm.mjs');
const WIN = process.platform === 'win32';
const NPM = WIN ? 'npm.cmd' : 'npm';
const pkg = JSON.parse(fs.readFileSync(path.join(APP, 'package.json'), 'utf8'));
const scripts = pkg.scripts ?? {};

/** Short names for the scripts whose npm names are long; every other script is its own name. */
const ALIASES = { render: 'render-project', prepare: 'prepare-project' };
const toScript = cmd => ALIASES[cmd] ?? cmd;
const toCommand = script => Object.entries(ALIASES).find(([, s]) => s === script)?.[0] ?? script;

/** One line each for the commands people use most; `mm help` lists the rest by name. */
const ABOUT = {
  analyze: 'stems, beat grid and aligned words of a project → analysis/',
  transcribe: "a song's timed words with ElevenLabs Scribe (free first run: the price)",
  voice: "a take of a script in an ElevenLabs voice, where no ElevenLabs MCP runs (free first run: the characters)",
  prepare: 'input/ (+ analysis/) → manifest.json',
  preview: 'Remotion Studio (mm preview <slug> opens one project, fastest)',
  stills: 'one frame per section, or the seconds you list',
  render: 'a render into out/<slug>/ (--preview: 10 s for review; --look=A,B; --frames=a-b)',
  benchmark: 'finds the fastest render concurrency for this machine (or one project)',
  'render-queue': 'renders waiting for the one render slot, across sessions',
  bundle: "a project's kept bundle, made or reused (mm render does it itself)",
  preflight: 'machine checks of a render before the user reviews it',
  'editor-check': "will mediamake's hosted editor open a project (only packages it hosts)",
  typo: 'the typokinetics shelf: list, show <id>, check, index, new <id>, demo <id>, contact <id>, sample <id>',
  glyphs: "a project's fonts as outline data (video/glyphs.ts) for GlyphLyrics and ChannelTitle",
  'clip-loop': "an overlay clip's seam and jumps; --pingpong writes a loop that has none",
  painted: 'painted cartoons (make-painted-cartoon): mm painted new <slug>, then contact sheets, strips, crops and loops of its frames',
  media: 'the shared media library (mm media help)',
  py: "a Python script with its own packages (# /// script) through uv, on a Python they have builds for, in UTF-8",
  golden: 'fixed frames of the fixtures compared with another commit',
  migrate: 'moves your projects, renders and brand kits into your workspace, ~/MediaMake (dry run; --yes to move)',
  workspace: 'where your work is on this machine: projects, renders, brand kits, notes…',
  engine: 'the engine by name (@mediamake/engine): its version, your pins, kept engines; codemod gives old imports its names',
  space: 'MediaMake Spaces: your personal space and your projects\', the same on every computer (sync, join, new, share)',
  notes: "your lessons for each skill, outside the repo (mm notes help)",
  update: 'brings this checkout up to GitHub without losing your edits, then npm ci, migrate and doctor',
  login: 'signs this computer in to MediaMake through your browser, no key to paste (mm login status; mm logout)',
  items: 'what your MediaMake account opens (MCPs, apps) and what is installed; mm items install --yes installs it all with the sign-in',
  submit: 'sends a skill, MCP or app you built to the MediaMake store for review (a dry run; --yes --made="<production>"); mm submit status',
  usage: "what this computer tells MediaMake about the skills you run (names and times only); mm usage off stops it",
  cloud: 'sets up a Claude Code cloud session to build and render there (workspace, browser, your spaces); mm cloud deliver <slug> hands the files over',
  access: "what this computer can do, for your projects' register; mm access open <project> lets a project's runs use it (closed until you do)",
  todo: "your projects' to-do queue: steps a cloud session could not do, waiting for a computer that can; mm todo pick <id> picks one up",
  run: "a production's run record: every step saved to the project, so a run stops in one place and goes on in another; mm run resume <slug> continues one",
  agents: 'sub-agents on the Anthropic API key (admins and Cohort): headless Claude runs with their cost and conversation kept; mm agents start "<task>" says the cap first',
  library: 'the Cloud Library: collections (Songs) of entries with fields and files, the same everywhere; search and read before fetching (mm library help)',
  doctor: 'checks this machine and checkout (Node, uv, yt-dlp, dependencies, builds, git, workspace, keys); --fix repairs',
};

const help = () => {
  // npm's own hooks (postinstall, pre<script>) aren't commands
  const hook = n => /^(pre|post)/.test(n) && (n.replace(/^(pre|post)/, '') in scripts || ['install', 'uninstall', 'pack', 'publish'].includes(n.replace(/^(pre|post)/, '')));
  const names = Object.keys(scripts).filter(n => !hook(n)).map(toCommand).sort();
  const width = Math.max(...names.map(n => n.length));
  console.log('mm: MediaMake studio commands (apps/studio). mm <command> [args…]\n');
  for (const n of names) console.log(`  ${n.padEnd(width)}  ${ABOUT[n] ?? ''}`.trimEnd());
  console.log(`\n  ${'where'.padEnd(width)}  the studio folder`);
  console.log(`  ${'link'.padEnd(width)}  put mm on your PATH (once per machine)`);
  console.log(`  ${'logout'.padEnd(width)}  sign this computer out of MediaMake`);
};

/** Writes a small launcher for this checkout's mm into npm's global bin folder (or --dir). */
const link = args => {
  const dirFlag = args.find(a => a.startsWith('--dir='))?.slice('--dir='.length);
  let dir = dirFlag;
  if (!dir) {
    const r = spawnSync(NPM, ['prefix', '-g'], { encoding: 'utf8', shell: WIN });
    if (r.status !== 0) throw new Error(`npm prefix -g failed: ${r.stderr}`);
    const prefix = r.stdout.trim();
    dir = WIN ? prefix : path.join(prefix, 'bin');
  }
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, WIN ? 'mm.cmd' : 'mm');
  const MARK = "MediaMake's mm";
  if (fs.existsSync(target) && !fs.readFileSync(target, 'utf8').includes(MARK)) {
    throw new Error(`${target} is another program called mm. Pass --dir=<a folder on your PATH> to put MediaMake's there.`);
  }
  const body = WIN
    ? `@echo off\r\nrem ${MARK} (written by mm link)\r\nnode "${SELF}" %*\r\n`
    : `#!/bin/sh\n# ${MARK} (written by mm link): ${REPO}\nexec node "${SELF}" "$@"\n`;
  fs.writeFileSync(target, body, { mode: 0o755 });
  const onPath = (process.env.PATH ?? '').split(path.delimiter).some(p => path.resolve(p) === path.resolve(dir));
  console.log(`✔ ${target} → ${SELF}`);
  if (!onPath) console.log(`  ${dir} is not on your PATH yet: add it, or run mm as \`npm run mm -- <command>\` from the repo.`);
};

/** A day: how often the hint to move your work out of the checkout comes back. */
const HINT_EVERY = 24 * 3600 * 1000;
const HINT_FILE = path.join(os.homedir(), '.mediamake', '.migrate-hint');

/**
 * Work in a folder the workspace replaced: say how to move it. Every time while nothing sees it (it is
 * in apps/lyrics_videos, or in apps/studio while the workspace is elsewhere); once a day while it is
 * in apps/studio with no workspace set yet.
 */
const remindMigrate = cmd => {
  if (['migrate', 'workspace', 'update', 'doctor'].includes(cmd)) return;
  if (withWork(path.join(REPO, 'apps', 'lyrics_videos'), ['projects', 'out', 'brands']).length) {
    console.error('⚠ Your projects, renders or brand kits are still in apps/lyrics_videos, which is now apps/studio.');
    console.error('  Move them: mm migrate (shows what moves), then mm migrate --yes.\n');
    return;
  }
  const found = withWork(APP, STUDIO_FOLDERS, NOT_WORK);
  if (!found.length) return;
  const set = workspaceSetting();
  const list = found.map(d => `${d}/`).join(', ');
  if (set && path.resolve(set.root) !== APP) {
    console.error(`⚠ apps/studio still has ${list}, but your workspace is ${set.root}, so nothing sees them there.`);
    console.error('  Move them: mm migrate (shows what moves), then mm migrate --yes.\n');
    return;
  }
  if (set) return;
  try {
    if (Date.now() - fs.statSync(HINT_FILE).mtimeMs < HINT_EVERY) return;
  } catch {}
  console.error(`ℹ Your work (${list}) is inside the checkout, in apps/studio. mm migrate moves it to ~/MediaMake, out of git's way (it lists what would move first).\n`);
  try {
    fs.mkdirSync(path.dirname(HINT_FILE), { recursive: true });
    fs.writeFileSync(HINT_FILE, `${new Date().toISOString()}\n`);
  } catch {}
};

const main = () => {
  let [cmd, ...rest] = process.argv.slice(2);
  // mm logout is the sign-in's own command (tools/login.mjs)
  if (cmd === 'logout') [cmd, rest] = ['login', ['logout', ...rest]];
  if (process.env.npm_package_name === 'lyrics_videos') {
    console.error(`ℹ lyrics_videos is now studio. Next time: mm ${toCommand(toScript(cmd ?? ''))} …`);
  }
  if (!cmd || cmd === 'help' || cmd === '--help' || cmd === '-h') return help();
  if (cmd === 'where') return console.log(APP);
  if (cmd === 'link') return link(rest);
  const script = toScript(cmd);
  if (!scripts[script]) {
    console.error(`mm: no command "${cmd}". mm help lists them.`);
    process.exit(1);
  }
  remindMigrate(cmd);
  // the render browser a cloud session set up (mm cloud: `browser` in ~/.mediamake/config.json), for every script
  if (!process.env.MM_BROWSER) {
    try {
      const browser = JSON.parse(fs.readFileSync(process.env.MEDIAMAKE_CONFIG ?? path.join(os.homedir(), '.mediamake', 'config.json'), 'utf8'))?.browser;
      if (typeof browser === 'string' && fs.existsSync(browser)) process.env.MM_BROWSER = browser;
    } catch {}
  }
  // every Python a script starts (mm analyze, kinetictype, thumbs, py…) speaks UTF-8: on Windows,
  // Python before 3.15 writes a pipe (Claude's shell, a captured spawn) in the ANSI code page, which
  // has no ✔ or →, and its first such print ends the run. Set PYTHONUTF8=0 yourself to opt out.
  process.env.PYTHONUTF8 ??= '1';
  // built, not committed: a pull or an edit in apps/mediamake leaves them stale (a no-op when current)
  // (not for update, which builds them after it pulls, or doctor, which reports them)
  if (!['sync-presets', 'update', 'doctor', 'items', 'submit', 'usage', 'login', 'cloud', 'access', 'todo', 'run', 'agents', 'library'].includes(script)) ensurePresets(APP, { soft: true });
  // --prefix finds the repo from any folder. npm sets INIT_CWD to the folder it starts in, and the
  // scripts resolve the paths you type against it: start npm where you are (INIT_CWD when mm itself
  // was run by npm: `npm run mm`, or an old `-w lyrics_videos` command)
  const npmArgs = ['--prefix', REPO, 'run', '--silent', script, '-w', pkg.name, '--', ...rest];
  const opts = { cwd: process.env.INIT_CWD ?? process.cwd(), stdio: 'inherit' };
  // Windows runs npm.cmd through cmd.exe, which would split a path with spaces into words: quote each one
  const cmdArg = a => (/^[\w@+=:,./\\-]+$/.test(a) ? a : `"${a.replace(/"/g, '\\"')}"`);
  const r = WIN
    ? spawnSync([NPM, ...npmArgs].map(cmdArg).join(' '), { ...opts, shell: true })
    : spawnSync(NPM, npmArgs, opts);
  if (r.error) throw r.error;
  process.exit(r.status ?? 1);
};

try {
  main();
} catch (err) {
  console.error(`mm: ${err instanceof Error ? err.message : err}`);
  process.exit(1);
}
