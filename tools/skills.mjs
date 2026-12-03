#!/usr/bin/env node
/**
 * skills: list, add, fork and publish this repo's Claude Code skills, and build skills.json, their registry.
 *
 * Every skill is public and committed: nothing about a skill is hidden. (Apps and MCPs are the
 * gated ones; they go through private/ and the catalog releases, see docs/catalog-releases.md.)
 *
 * Where skills live:
 *   .agents/skills/<name>/     the skill's files, committed
 *   .claude/skills/<name>      a committed symlink to them, so the skill loads for anyone who
 *                              opens the repo in Claude Code
 *   <workspace>/skills/<name>/ your own: variants you forked and ones your team shared (media sync),
 *                              outside the repo (~/MediaMake/skills unless ~/.mediamake/config.json
 *                              names another workspace), linked from ~/.claude/skills/<name> so every
 *                              session loads them. Never in skills.json; making or pulling one never
 *                              changes a file git tracks.
 * `publish` sends one of yours to the repo as a pull request (from a temporary worktree: this checkout
 * is never touched); once it has merged and you pulled, `tidy` drops your copy. A new skill made as a
 * real folder in .claude/skills is public too; `add` moves it to .agents/skills here and links it.
 *
 * skills.json (mediamake.skills/v1) is the registry: every skill's name, category, summary, where it
 * is and what it is a variant of. It is built, never committed (git ignores it): the site's build and
 * dev server write it with `index` (homepage Skills tab, /skills and /skills/<name>, the Library and
 * the releases board read it), and the media CLI's export reads `registry()` in-process. Nothing else
 * parses SKILL.md. The list of every skill is `list` here and https://mediamake.microfox.app/skills.
 *
 * Usage: node tools/skills.mjs list [--category=<c>] [--json]
 *        node tools/skills.mjs add <name> | --all [--dry-run]   checks, then moves a .claude/skills
 *                                                               folder to .agents/skills and links it
 *        node tools/skills.mjs fork <base> <new-name> [--like=<ref>] [--repo]   a variant of a skill,
 *            yours in the workspace (--repo: in .agents/skills of this checkout, on a branch)
 *        node tools/skills.mjs publish <name> [--yes] [--made="<production>" [--made-url=<link>]] [--no-push]
 *            one of yours into the repo as a PR (a dry run without --yes). --made names the finished
 *            production made with it; maintainers (admins) and Cohort members may leave it out
 *        node tools/skills.mjs tidy [--yes]                  drops your copies the repo has now, broken
 *            links in ~/.claude/skills, and moves loose .claude/skills folders into the workspace
 *        node tools/skills.mjs diff <variant> [--stat] [--json]   what the variant changed against its
 *            base at the fork commit, and what the base changed since
 *        node tools/skills.mjs diff --all --json              the same numbers for every variant
 *        node tools/skills.mjs index [--quiet]                writes skills.json (a build step)
 *        node tools/skills.mjs check [--hook=session|edit]    fails when a skill holds a key, a token or
 *            a path on this machine, an MCP table it can't read, or a log that tells sessions to edit it
 *            (exit 1; as a Claude Code hook: a SessionStart note, or exit 2 after a tool changed a
 *            skill). CI runs it on every PR.
 *
 * Lessons: a skill's `## Feedback log` or `## Lessons log` is shared and changes only in a PR. New
 * lessons go in the user's notes, outside the repo (`mm notes add <skill> "…"`, apps/studio/scripts/
 * notes.ts); `mm notes promote` brings them to the log as a PR. `check` fails on a log that doesn't
 * say so, or on an old "append to the log at the bottom" rule.
 *
 * Names are <verb>-<thing>, the verb is the category (see CATEGORIES); a variant is
 * <base>-like-<ref> (or <base>-v<N> for a frozen older version) and says `variant-of` in its
 * frontmatter metadata, plus `forked-from: <base>@<commit>` when `fork` made it. `metadata.category`
 * overrides the verb. A skill that needs another skill's output says so in `metadata.depends-on`
 * (comma-separated names); the dependency is one-way.
 *
 * The MCPs a skill works with go in one table in its SKILL.md (by convention under
 * `## First: check the MCPs`), which the skill reads when it runs and the catalog offers when it is
 * installed (as choices, saying what each one is for and what the skill loses without it):
 *
 *   | MCP | Need | Used for | Without it |
 *   |---|---|---|---|
 *   | `mcp/elevenlabs` | required | sound effects for intros and end screens | no sound at all |
 *
 * Need is required (its main job needs it), recommended or optional; no `|` inside a cell. The
 * MCPs are catalog items: ours, or ones made by others listed in
 * apps/mediamake/lib/catalog/third-party.json. `check` fails on a malformed table.
 *
 * Where a skill's steps can run goes in a second table, its run sheet (by convention under
 * `## Where it runs`): each step, what it needs from the place that runs it (the words in
 * tools/places.mjs), whether a person must say yes first, whether it is safe to do twice, and what
 * happens on a place that lacks what it needs: "a to-do …" when it waits for a place that has it,
 * else what the place does instead. A run in the cloud that reaches a step that waits posts it as a
 * to-do (apps/mediamake/docs/cloud-device-runs.md):
 *
 *   | Step | Needs | A person's yes | Safe to repeat | Without it |
 *   |---|---|---|---|---|
 *   | Render | `render` | no | yes | runs anywhere |
 *   | Upload to YouTube | `mcp:browse-hack`, `browser:youtube` | no | no | a to-do: upload the release from a device signed in to the channel |
 *
 * `check` fails on a malformed table; `add`, `publish` and `mm submit` refuse a skill that has none. A
 * skill from before run sheets runs whole, where it was started.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deviceOnly, parseNeeds, runsOf } from './places.mjs';
import { openPr, stamp } from './upstream.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLAUDE = path.join(ROOT, '.claude', 'skills');
const AGENTS = path.join(ROOT, '.agents', 'skills');
const REGISTRY = path.join(ROOT, 'skills.json');
const LOCK = path.join(ROOT, 'skills-lock.json');
const THIRD_PARTY = path.join(ROOT, 'apps', 'mediamake', 'lib', 'catalog', 'third-party.json');
export const REGISTRY_SCHEMA = 'mediamake.skills/v1';

const expandHome = p => (p === '~' ? os.homedir() : p.startsWith('~/') ? path.join(os.homedir(), p.slice(2)) : p);
const tilde = p => (p === os.homedir() || p.startsWith(os.homedir() + path.sep) ? `~${p.slice(os.homedir().length)}` : p);

/**
 * The user's workspace, read at call time: MEDIAMAKE_WORKSPACE, else `workspace` at the top of
 * ~/.mediamake/config.json (MEDIAMAKE_CONFIG names another file), else ~/MediaMake. The same rule as
 * apps/studio/scripts/workspace.ts; skills are always <workspace>/skills.
 */
export const workspaceRoot = () => {
  const env = process.env.MEDIAMAKE_WORKSPACE?.trim();
  if (env) return path.resolve(expandHome(env));
  try {
    const set = JSON.parse(fs.readFileSync(process.env.MEDIAMAKE_CONFIG ?? path.join(os.homedir(), '.mediamake', 'config.json'), 'utf8')).workspace;
    if (typeof set === 'string' && set.trim()) return path.resolve(expandHome(set.trim()));
  } catch {
    // no config, or not JSON: the default
  }
  return path.join(os.homedir(), 'MediaMake');
};
/** Your own skills' folders. */
export const ownSkillsDir = () => path.join(workspaceRoot(), 'skills');
/** Claude Code's personal skills, which every session loads; yours are linked here. */
export const userSkillsDir = () => path.join(os.homedir(), '.claude', 'skills');
const SKILL_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** How much a skill gets out of an MCP it uses (UseNeed in apps/mediamake/lib/catalog/types.ts). */
export const NEEDS = ['required', 'recommended', 'optional'];
/** Our own MCPs, released through the catalog rather than listed in third-party.json. */
const OUR_MCPS = new Set(['mcp/browse-hack', 'mcp/mediamake', 'mcp/projectsync']);
const MCP_HEADER = /^\|\s*MCP\s*\|\s*Need\s*\|\s*Used for\s*\|\s*Without it\s*\|$/i;
const RUN_HEADER = /^\|\s*Step\s*\|\s*Needs\s*\|\s*(A person's\s+)?yes\s*\|\s*(Safe to\s+)?repeat\s*\|\s*Without it\s*\|$/i;
/** What stops `add`, `publish` and `mm submit`: a skill is made with its run sheet. */
export const NO_RUN_SHEET = "SKILL.md has no run sheet: add `## Where it runs` with the table | Step | Needs | A person's yes | Safe to repeat | Without it | (apps/mediamake/docs/cloud-device-runs.md)";

/**
 * Category by name prefix: what each verb means. Order is the order the site lists them in. `internal`
 * categories hold sub-skills and housekeeping (other skills call them, or they look after the
 * machine or the skills): the site lists them only when its "Internal" filter is on. A skill
 * overrides its category with `metadata.internal: true|false` in its SKILL.md.
 */
export const CATEGORIES = [
  { id: 'make', prefix: 'make-', about: 'Media making: videos and audio (the only skills that start with make-)' },
  { id: 'create', prefix: 'create-', about: 'Images and artwork' },
  { id: 'pack', prefix: 'pack-', about: 'Kits and packs that bundle several outputs' },
  { id: 'revise', prefix: 'revise-', about: 'Review loops with the user' },
  { id: 'analyze', prefix: 'analyze-', about: 'Breaking media down for later edits', internal: true },
  { id: 'write', prefix: 'write-', about: 'Text: titles, descriptions, metadata' },
  { id: 'cleanup', prefix: 'cleanup-', about: 'Housekeeping: disk space, archives and backups', internal: true },
  { id: 'update', prefix: 'update-', about: 'Keeping what MediaMake installed up to date', internal: true },
  { id: 'mm', prefix: 'mm-', about: 'Managing MediaMake items: making, forking, uploading, submitting and publishing them', internal: true },
  { id: 'remotion', prefix: 'remotion-', about: 'Remotion reference (installed from remotion-dev/skills)', internal: true },
  { id: 'other', about: 'Everything else' },
];

/** The rule MediaMake is run by (also RULE in apps/mediamake/lib/catalog/types.ts): publish asks for the production that proves it. */
export const RULE = "We publish nothing we don't use.";

const args = process.argv.slice(2);
const flags = args.filter(a => a.startsWith('--'));
const [cmd, a1, a2] = args.filter(a => !a.startsWith('--'));
const flag = k => flags.find(f => f.startsWith(`--${k}=`))?.slice(k.length + 3);
const rel = p => path.relative(ROOT, p);

/**
 * name, description, version and one level of metadata from a SKILL.md's frontmatter. Values are
 * single lines, or folded/literal blocks (`>` / `|`).
 */
export const frontmatter = file => {
  const text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const m = text.match(/^---\n([\s\S]*?)\n---/);
  const out = { metadata: {} };
  if (!m) return out;
  const lines = m[1].split('\n');
  let inMeta = false;
  for (let i = 0; i < lines.length; i++) {
    const top = lines[i].match(/^([a-zA-Z_-]+):\s*(.*)$/);
    const sub = lines[i].match(/^\s+([a-zA-Z_-]+):\s*(.*)$/);
    let key;
    let value;
    let meta = false;
    if (top) {
      inMeta = top[1] === 'metadata' && !top[2].trim();
      if (inMeta) continue;
      [key, value] = [top[1], top[2]];
    } else if (sub && inMeta) [key, value, meta] = [sub[1], sub[2], true];
    else continue;
    if (/^[>|][+-]?$/.test(value.trim())) {
      const block = [];
      const indent = meta ? 4 : 2;
      while (i + 1 < lines.length && (lines[i + 1].startsWith(' '.repeat(indent)) || !lines[i + 1].trim())) block.push(lines[++i].trim());
      value = value.trim().startsWith('>') ? block.join(' ').replace(/\s+/g, ' ') : block.join('\n');
    }
    if (meta) out.metadata[key] = unquote(value);
    else out[key] = unquote(value);
  }
  return out;
};
const unquote = v => v.trim().replace(/^(['"])([\s\S]*)\1$/, '$2');
/** SKILL.md descriptions escape angle brackets for the markdown around them. */
const decode = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

const categoryOf = (name, meta) =>
  meta.category ?? CATEGORIES.find(c => (c.prefix && name.startsWith(c.prefix)) || (c.suffix && name.endsWith(c.suffix)))?.id ?? 'other';

/** Listed only behind the site's "Internal" filter: the category's default, or the SKILL.md's own say. */
const internalOf = (category, meta) =>
  meta.internal === 'true' ? true : meta.internal === 'false' ? false : !!CATEGORIES.find(c => c.id === category)?.internal;

/** "make-video-music-remix" → "Make video music remix". */
const humanize = name => {
  const words = name.replace(/[-_]+/g, ' ').trim();
  return words ? words[0].toUpperCase() + words.slice(1) : name;
};

/** What a variant is modelled on: `metadata.variant-ref`, else its name past the base's (`-like-<ref>`, `-v<N>`). */
const variantRefOf = (name, base, meta) => {
  if (meta['variant-ref']) return meta['variant-ref'];
  if (!base || !name.startsWith(`${base}-`)) return undefined;
  return name.slice(base.length + 1).replace(/^like-/, '') || undefined;
};

/** Markdown emphasis and code marks off a table cell: the catalog shows it as plain text. */
const plainCell = s => s.replace(/\*\*|__|`/g, '').trim();

/**
 * The MCPs a skill works with, from the `| MCP | Need | Used for | Without it |` table in its
 * SKILL.md (see the header comment), and what is wrong with the table, by line.
 */
const mcpTable = file => {
  const lines = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n').split('\n');
  // a table shown as an example, inside a code block, is not the skill's own
  let fenced = false;
  const start = lines.findIndex(line => {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    return !fenced && MCP_HEADER.test(line.trim());
  });
  const mcps = [];
  const errors = [];
  if (start < 0) return { mcps, errors };
  if (!/^\|[\s:|-]+\|$/.test(lines[start + 1]?.trim() ?? '')) errors.push(`SKILL.md:${start + 2}: the MCP table needs its |---| row under the header`);
  for (let i = start + 2; i < lines.length && lines[i].trim().startsWith('|'); i++) {
    const at = `SKILL.md:${i + 1}`;
    const cells = lines[i].trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
    if (cells.length !== 4) {
      errors.push(`${at}: an MCP row has 4 cells (MCP | Need | Used for | Without it), this one ${cells.length}; no | inside a cell`);
      continue;
    }
    const [rawId, rawNeed, usedFor, without] = cells;
    const id = plainCell(rawId);
    const need = plainCell(rawNeed).toLowerCase();
    if (!/^mcp\/[a-z0-9][a-z0-9-]{0,63}$/.test(id)) errors.push(`${at}: "${rawId}" isn't a catalog MCP id like \`mcp/elevenlabs\``);
    else if (!NEEDS.includes(need)) errors.push(`${at}: need "${rawNeed}" isn't one of ${NEEDS.join(', ')}`);
    else if (!plainCell(usedFor) || !plainCell(without)) errors.push(`${at}: say what ${id} is used for and what the skill loses without it`);
    else if (mcps.some(m => m.id === id)) errors.push(`${at}: ${id} is in the table twice`);
    else mcps.push({ id, need, for: plainCell(usedFor), without: plainCell(without) });
  }
  return { mcps, errors };
};

/**
 * A skill's run sheet, from the `| Step | Needs | A person's yes | Safe to repeat | Without it |` table
 * in its SKILL.md (see the header comment): its steps in order, and what is wrong with the table, by line.
 */
export const runSheet = file => {
  const lines = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n').split('\n');
  let fenced = false;
  const start = lines.findIndex(line => {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    return !fenced && RUN_HEADER.test(line.trim());
  });
  const steps = [];
  const errors = [];
  if (start < 0) return { steps, errors, found: false };
  if (!/^\|[\s:|-]+\|$/.test(lines[start + 1]?.trim() ?? '')) errors.push(`SKILL.md:${start + 2}: the run sheet needs its |---| row under the header`);
  const yesNo = cell => ({ yes: true, no: false })[plainCell(cell).toLowerCase()];
  for (let i = start + 2; i < lines.length && lines[i].trim().startsWith('|'); i++) {
    const at = `SKILL.md:${i + 1}`;
    const cells = lines[i].trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
    if (cells.length !== 5) {
      errors.push(`${at}: a run sheet row has 5 cells (Step | Needs | A person's yes | Safe to repeat | Without it), this one ${cells.length}; no | inside a cell`);
      continue;
    }
    const step = plainCell(cells[0]).replace(/^\d+[.)]\s*/, '');
    const { needs, bad } = parseNeeds(cells[1]);
    const [yes, repeat] = [yesNo(cells[2]), yesNo(cells[3])];
    const without = plainCell(cells[4]);
    if (!step) errors.push(`${at}: the step has no name`);
    else if (steps.some(s => s.step === step)) errors.push(`${at}: the step "${step}" is in the run sheet twice`);
    else if (bad.length) errors.push(`${at}: "${bad.join('", "')}" isn't a need: render, key:<name>, mcp:<id>, app:<name>, browser:<site>, media:library, or nothing (tools/places.mjs)`);
    else if (yes === undefined || repeat === undefined) errors.push(`${at}: "A person's yes" and "Safe to repeat" are yes or no`);
    // every place that is set up renders, so only a need a place may lack asks for its "Without it"
    else if (needs.some(n => n !== 'render') && (!without || /^(-|–|—)$/.test(without))) errors.push(`${at}: say what happens when no place has ${needs.filter(n => n !== 'render').join(', ')}`);
    else steps.push({ step, needs, yes, repeat, ...(without && !/^(-|–|—)$/.test(without) && { without }) });
  }
  if (!steps.length && !errors.length) errors.push(`SKILL.md:${start + 1}: the run sheet has no steps`);
  return { steps, errors, found: true };
};

/** skills-lock.json: skills vendored from other repos (`npx skills add`), by name → `owner/repo`. */
const vendored = () => {
  try {
    const lock = JSON.parse(fs.readFileSync(LOCK, 'utf8'));
    return new Map(Object.entries(lock.skills ?? {}).filter(([, s]) => s.sourceType === 'github' && s.source).map(([name, s]) => [name, s.source]));
  } catch {
    return new Map();
  }
};

/** The MCP ids listed in third-party.json. */
const thirdPartyIds = () => {
  try {
    return new Set(JSON.parse(fs.readFileSync(THIRD_PARTY, 'utf8')).items.map(item => item.id));
  } catch {
    return new Set();
  }
};

/** A YouTube link that stands alone on a line: the video a README opens with. */
/**
 * Where a skill comes from, when it is taken from or built on someone else's work: its README's
 * `source` (an https link and nothing else), `credit` (who made it, one line) and `license` (an SPDX id
 * or a short name). The same rules as apps/mediamake/lib/catalog/skill-profile.ts, which shows them.
 */
export const sourceLink = value => {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text || text.length > 300 || /\s/.test(text)) return undefined;
  try {
    const url = new URL(text);
    return url.protocol === 'https:' && url.hostname.includes('.') && !url.username && !url.password ? url.href : undefined;
  } catch {
    return undefined;
  }
};
export const sourceCredit = value => (typeof value === 'string' && value.trim() && value.trim().length <= 120 && !/[<>\p{Cc}]/u.test(value.trim()) ? value.trim() : undefined);
export const sourceLicense = value => (typeof value === 'string' && /^[\w.+() -]{1,60}$/.test(value.trim()) ? value.trim() : undefined);

const README_VIDEO =/^\s*<?(https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?[^\s>]*v=|shorts\/|embed\/|live\/)|youtu\.be\/)[\w-]{11}[^\s>]*)>?\s*$/m;
const YOUTUBE_ID_IN = /(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([\w-]{11})/;

/**
 * A skill's store listing as its README.md gives it (apps/mediamake/docs/item-readme.md): the
 * frontmatter's `description`, `tags` and `headshot` (a 16:9 picture: a file in the skill's folder or an
 * https link), and the video the README opens with. With no `headshot` the video's thumbnail is the
 * headshot. Null when the skill has no README.md. `bytes` and `files` are the whole folder's.
 */
export const readmeListing = dir => {
  const file = path.join(dir, 'README.md');
  if (!fs.existsSync(file)) return null;
  const fm = frontmatter(file);
  const body = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n').replace(/^---\n[\s\S]*?\n---\n?/, '');
  const video = fm.video || body.match(README_VIDEO)?.[1];
  const youtubeId = video?.match(YOUTUBE_ID_IN)?.[1];
  const tags = String(fm.tags ?? '')
    .replace(/^\[|\]$/g, '')
    .split(',')
    .map(tag => unquote(tag).toLowerCase().replace(/[\s_]+/g, '-').replace(/[^a-z0-9-]/g, ''))
    .filter(Boolean);
  let headshot = fm.headshot;
  // a file must be inside the skill's folder
  if (headshot && !/^https:\/\//.test(headshot)) {
    const at = path.resolve(dir, headshot);
    headshot = at.startsWith(dir + path.sep) && fs.existsSync(at) ? path.relative(dir, at).split(path.sep).join('/') : undefined;
  }
  const listing = {
    description: fm.description ? decode(fm.description).slice(0, 300) : undefined,
    tags: tags.length ? [...new Set(tags)].slice(0, 12) : undefined,
    headshot: headshot || (youtubeId ? `https://img.youtube.com/vi/${youtubeId}/maxresdefault.jpg` : undefined),
    video,
    // who it is for and how it sits among other skills, until someone sets them on its page
    nature: ['private-use', 'shared-use'].includes(fm.nature) ? fm.nature : undefined,
    type: /^[a-z][a-z0-9-]{1,30}$/.test(fm.type ?? '') ? fm.type : undefined,
    // the work it was taken from or built on: its link, who made it and its licence (a credit goes with a link)
    source: sourceLink(fm.source),
    credit: sourceLink(fm.source) ? sourceCredit(fm.credit) : undefined,
    license: sourceLink(fm.source) ? sourceLicense(fm.license) : undefined,
  };
  return Object.fromEntries(Object.entries(listing).filter(([, v]) => v !== undefined));
};

/**
 * How a skill's README stands on crediting its source (apps/mediamake/docs/item-readme.md › Where it
 * comes from): a `source` that isn't an https link and a credit or a licence with no source are
 * problems; a licence file beside a README that names no source is a note, since the skill may carry
 * its maker's own licence. `at` is how the folder is named in the lines.
 */
export const sourceChecks = (dir, at = path.relative(ROOT, dir)) => {
  const file = path.join(dir, 'README.md');
  const fm = fs.existsSync(file) ? frontmatter(file) : {};
  const under = name => [at.split(path.sep).join('/'), name].filter(Boolean).join('/');
  const readme = under('README.md');
  const out = [];
  if (fm.source && !sourceLink(fm.source)) out.push({ problem: `${readme} source: "${fm.source}" isn't an https link to the original` });
  if (!fm.source && (fm.credit || fm.license)) out.push({ problem: `${readme} names a ${fm.credit ? 'credit' : 'license'} but no source: add source: <the https link to the original>` });
  if (fm.source && fm.credit && !sourceCredit(fm.credit)) out.push({ problem: `${readme} credit: one line of plain words, 120 characters at most` });
  if (fm.source && fm.license && !sourceLicense(fm.license)) out.push({ problem: `${readme} license: an SPDX id or a short name, like MIT or Apache-2.0` });
  const licence = !fm.source && fs.existsSync(dir) && fs.readdirSync(dir).find(name => /^(licen[cs]e|notice|copying)(\.(md|txt))?$/i.test(name));
  if (licence) out.push({ note: `${under(licence)} is there but the README names no source:a skill taken from or built on someone else's work credits and links it (source, credit and license in the README's frontmatter)` });
  return out;
};

/** How big a skill's folder is: every file in it. */
export const folderSize = dir => {
  let bytes = 0;
  let files = 0;
  const walk = d => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) walk(path.join(d, e.name));
      else if (e.isFile()) (files++, (bytes += fs.statSync(path.join(d, e.name)).size));
    }
  };
  walk(dir);
  return { bytes, files };
};

/** How many files of one folder the registry names: a skill's page lists them (its file browser). */
const MAX_PATHS = 300;

/** Every file under a folder, as paths inside it, folders' files after the folder's own; dotfiles and node_modules left out. */
export const folderPaths = (dir, max = MAX_PATHS) => {
  const paths = [];
  const walk = (d, prefix) => {
    const entries = fs.readdirSync(d, { withFileTypes: true }).filter(e => !e.name.startsWith('.') && e.name !== 'node_modules').sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries) if (e.isFile() && paths.length < max) paths.push(prefix + e.name);
    for (const e of entries) if (e.isDirectory() && paths.length < max) walk(path.join(d, e.name), `${prefix}${e.name}/`);
  };
  if (fs.existsSync(dir)) walk(dir, '');
  return paths;
};

const STUDIO = 'apps/studio';
const SETUP_FILE = /(?<![\w/.@-])(?:apps\/studio\/)?(scripts\/[\w./-]+\.(?:ts|mjs|py))(?![\w-])/g;

/**
 * The framework code a skill's SKILL.md names, for its page's file browser: the engine folders
 * (apps/studio/engine.json's names, written as `@mediamake/engine/<name>` or by their folder, `src/amv`)
 * and the studio scripts (`scripts/amv.ts`). Only what exists in `root`.
 */
export const codeUsed = (dir, root = ROOT) => {
  let text = '';
  let names = {};
  try {
    text = fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8');
    names = JSON.parse(fs.readFileSync(path.join(root, STUDIO, 'engine.json'), 'utf8')).names ?? {};
  } catch {
    return [];
  }
  const used = [];
  for (const [name, folder] of Object.entries(names)) {
    const byFolder = folder.includes('/') ? folder : `${STUDIO}/${folder}`;
    const named = new RegExp(`@mediamake/engine/${name}(?![\\w-])|(?<![\\w/.-])${byFolder.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`).test(text);
    const at = path.join(root, STUDIO, folder);
    if (named && fs.statSync(at, { throwIfNoEntry: false })?.isDirectory()) used.push({ kind: 'engine', label: folder, path: `${STUDIO}/${folder}`, files: folderPaths(at, 120) });
  }
  const seen = new Set();
  for (const [, file] of text.matchAll(SETUP_FILE)) {
    if (seen.has(file) || !fs.statSync(path.join(root, STUDIO, file), { throwIfNoEntry: false })?.isFile()) continue;
    seen.add(file);
    used.push({ kind: 'setup', label: file, path: `${STUDIO}/${file}` });
  }
  return used.slice(0, 20);
};

/**
 * A skill folder as its SKILL.md describes it, the shape `checks` takes. `where` is what only the
 * skills folders say (allSkills knows it); the media CLI reads the variants it shares this way.
 */
export const skillAt = (name, dir, where = {}) => {
  const fm = frontmatter(path.join(dir, 'SKILL.md'));
  const variantOf = fm.metadata['variant-of'];
  const { mcps, errors: mcpErrors } = mcpTable(path.join(dir, 'SKILL.md'));
  const sheet = runSheet(path.join(dir, 'SKILL.md'));
  return {
    name,
    dir,
    /** false: a real folder in .claude/skills, not moved to .agents/skills yet */
    moved: where.moved,
    linked: where.linked,
    category: categoryOf(name, fm.metadata),
    internal: internalOf(categoryOf(name, fm.metadata), fm.metadata),
    title: fm.metadata.title,
    variantOf,
    variantRef: variantOf ? variantRefOf(name, variantOf, fm.metadata) : undefined,
    forkedFrom: fm.metadata['forked-from'],
    forked: fm.metadata.forked,
    dependsOn: (fm.metadata['depends-on'] ?? '').split(',').map(d => d.trim()).filter(Boolean),
    mcps,
    mcpErrors,
    /** The run sheet's steps (none: a skill from before run sheets, which runs whole where it was started). */
    steps: sheet.steps,
    stepErrors: sheet.errors,
    hasRunSheet: sheet.found,
    upstream: where.upstream,
    version: fm.version ?? fm.metadata.version,
    description: fm.description ?? '',
    frontName: fm.name,
    /** Its store listing from README.md (null: it has none yet, and its page writes a default one). */
    listing: readmeListing(dir),
  };
};

/** Every skill in .claude/skills (and public ones not linked yet). */
export const allSkills = () => {
  const names = new Set([...(fs.existsSync(CLAUDE) ? fs.readdirSync(CLAUDE) : []), ...(fs.existsSync(AGENTS) ? fs.readdirSync(AGENTS) : [])]);
  const upstreams = vendored();
  const skills = [];
  for (const name of [...names].sort()) {
    const link = path.join(CLAUDE, name);
    const pub = path.join(AGENTS, name);
    const isLink = fs.existsSync(link) && fs.lstatSync(link).isSymbolicLink();
    const isDir = fs.existsSync(link) && !isLink && fs.statSync(link).isDirectory();
    if (!isLink && !isDir && !fs.existsSync(path.join(pub, 'SKILL.md'))) continue;
    const dir = isDir ? link : pub;
    if (!fs.existsSync(path.join(dir, 'SKILL.md'))) continue;
    skills.push(skillAt(name, dir, { moved: !isDir, linked: isLink || isDir, upstream: upstreams.get(name) }));
  }
  return skills;
};

/** Whether ~/.claude/skills/<name> is the link to your own copy. */
const linkedOwn = name => {
  try {
    return fs.realpathSync(path.join(userSkillsDir(), name)) === fs.realpathSync(path.join(ownSkillsDir(), name));
  } catch {
    return false;
  }
};

/** Your own skills, in <workspace>/skills (`own: true`; `linked`: loaded through ~/.claude/skills). */
export const ownSkills = () => {
  const dir = ownSkillsDir();
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .sort()
    .filter(name => SKILL_NAME.test(name) && fs.existsSync(path.join(dir, name, 'SKILL.md')))
    .map(name => ({ ...skillAt(name, path.join(dir, name), { moved: false, linked: linkedOwn(name) }), own: true }));
};

/** ~/.claude/skills/<name> → <workspace>/skills/<name>, so every session loads it. */
export const linkOwn = name => {
  const link = path.join(userSkillsDir(), name);
  const st = fs.lstatSync(link, { throwIfNoEntry: false });
  if (st && linkedOwn(name)) return link;
  // a link to nothing is left over from a copy that was moved or tidied: replace it
  if (st && !(st.isSymbolicLink() && !fs.existsSync(link))) throw new Error(`${tilde(link)} is another skill: move it away, then link again`);
  if (st) fs.unlinkSync(link);
  fs.mkdirSync(userSkillsDir(), { recursive: true });
  fs.symlinkSync(path.join(ownSkillsDir(), name), link, 'dir');
  return link;
};

/** The repo's skills, then yours that the repo doesn't have. */
const everySkill = () => {
  const repo = allSkills();
  const names = new Set(repo.map(s => s.name));
  return [...repo, ...ownSkills().filter(s => !names.has(s.name))];
};

/** The description's first sentence, short enough for a table cell or a card. */
const summary = d => {
  const first = decode(d.split(/(?<!\b(?:e\.g|i\.e|etc)\.)(?<=[.!?])\s+(?=[A-Z])/)[0]);
  return first.length > 170 ? `${first.slice(0, 167).trimEnd()}…` : first;
};

/** "elevenlabs (required), browse-hack (recommended)". */
const mcpList = mcps => mcps.map(m => `${m.id.slice('mcp/'.length)} (${m.need})`).join(', ');

const list = () => {
  let skills = everySkill();
  const repoNames = new Set(allSkills().map(s => s.name));
  const shadowing = ownSkills().filter(s => repoNames.has(s.name));
  const cat = flag('category');
  if (cat) skills = skills.filter(s => s.category === cat);
  if (flags.includes('--json')) return console.log(JSON.stringify(skills.map(({ dir, ...s }) => ({ ...s, dir: s.own ? dir : rel(dir) })), null, 2));
  const mark = s => (s.own ? '◆' : s.moved ? '●' : '○');
  const where = s => (s.own ? (s.linked ? '' : `  [not linked in ${tilde(userSkillsDir())}: node tools/skills.mjs tidy --yes]`) : s.linked ? '' : '  [not linked in .claude/skills]');
  for (const c of CATEGORIES) {
    const group = skills.filter(s => s.category === c.id);
    if (!group.length) continue;
    console.log(`\n${c.id} · ${c.about}`);
    for (const s of group) console.log(`  ${mark(s)} ${s.name}${s.variantOf ? ` (variant of ${s.variantOf})` : ''}${s.dependsOn.length ? ` (needs ${s.dependsOn.join(', ')})` : ''}${s.mcps.length ? ` (MCPs: ${mcpList(s.mcps)})` : ''}${where(s)}`);
  }
  console.log(`\n● in .agents/skills  ◆ yours, in ${tilde(ownSkillsDir())} (node tools/skills.mjs publish <name> makes it public)  ○ a folder in .claude/skills, not moved yet (node tools/skills.mjs add --all, or tidy --yes keeps it as yours)`);
  for (const s of shadowing) console.log(`⚠ ${s.name}: the repo has it now, and your copy in ${tilde(ownSkillsDir())} is what sessions load. node tools/skills.mjs tidy --yes drops yours when they are the same.`);
};

/** The files a skill's checks read, and the only ones `media sync` shares: text, never binaries. */
export const TEXT_FILE = /\.(md|mjs|js|ts|tsx|py|json|txt|sh|ya?ml|env)$/;

/** A home folder's path: /Users/<name>, /home/<name>, C:\Users\. */
const HOME_PATH = /\/(?:Users|home)\/[^/\s…]+/g;
/**
 * Whether a line names a path on this machine. A /Users/<name> or /home/<name> is one unless it sits
 * inside a relative path, as in prose such as "it nests Downloads/Users/…" (the word it is joined to
 * starts with a letter or a dot, not /, ~ or a scheme): /Volumes/Mac/Users/me, file:///Users/me,
 * "~/x/Users/me" and `=/Users/me` all still count.
 */
export const hasLocalPath = line => {
  if (/C:\\Users\\/i.test(line)) return true;
  for (const m of line.matchAll(HOME_PATH)) {
    // the word this match is part of: back to a space, a quote, a bracket, = , ; |
    const before = line.slice(0, m.index);
    const word = before.slice(before.search(/[^\s"'`([{<=,;|]*$/));
    if (!/^[A-Za-z0-9_.][\w.@+-]*(?:\/[\w.@+ -]*)*$/.test(word)) return true;
  }
  return false;
};

/** What in one line of a skill must not be committed: a path on this machine, a key or a token. */
export const lineProblems = line => {
  const problems = [];
  if (hasLocalPath(line)) problems.push('has a path on this machine');
  if (/(sk-[a-zA-Z0-9_-]{20,}|AKIA[0-9A-Z]{16}|gh[pousr]_[a-zA-Z0-9]{30,}|xox[bap]-[a-zA-Z0-9-]{10,}|AIza[0-9A-Za-z_-]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY|eyJ[a-zA-Z0-9_-]{30,}\.)/.test(line)) problems.push('looks like an API key or token');
  return problems;
};

/**
 * Lessons go in the user's notes (`mm notes add <skill>`, apps/studio/scripts/notes.ts), never in a
 * committed SKILL.md: a skill with a Feedback or Lessons log says so in it, and no skill still tells
 * a session to append to its own log.
 */
const LOG_HEADING = /^## (Feedback log|Lessons log|Log)\s*$/m;
const OLD_LOG_RULES = /Append dated entries|Add entries at the bottom|Append new user feedback|Add an entry whenever/;
export const lessonProblems = skill => {
  const text = fs.readFileSync(path.join(skill.dir, 'SKILL.md'), 'utf8');
  const problems = [];
  const old = text.split('\n').findIndex(l => OLD_LOG_RULES.test(l));
  if (old >= 0) problems.push(`SKILL.md:${old + 1} tells sessions to write lessons into the skill: they go in the user's notes (mm notes add ${skill.name} "…")`);
  if (LOG_HEADING.test(text) && !text.includes(`mm notes add ${skill.name} `)) problems.push(`its log doesn't say where new lessons go: \`mm notes add ${skill.name} "…"\` (see mm-publish-item)`);
  return problems;
};

/** What must not be committed (problems) or deserves a look (notes): every skill is public on GitHub. */
export const checks = skill => {
  const problems = [];
  const notes = [];
  if (skill.frontName !== skill.name) problems.push(`SKILL.md says name: ${skill.frontName}, the folder is ${skill.name}`);
  const names = new Set(allSkills().map(s => s.name));
  for (const d of skill.dependsOn) if (!names.has(d)) notes.push(`depends on ${d}, which isn't a skill in this repo`);
  const listed = thirdPartyIds();
  for (const m of skill.mcps) {
    if (!listed.has(m.id) && !OUR_MCPS.has(m.id)) notes.push(`uses ${m.id}, which isn't one of ours or in ${rel(THIRD_PARTY)}: list it there so installs can offer it`);
  }
  // a skill here is shared use: its README follows the guide (apps/mediamake/docs/item-readme.md)
  const readme = path.join(skill.dir, 'README.md');
  if (fs.existsSync(readme)) {
    const sections = [...fs.readFileSync(readme, 'utf8').replace(/```[\s\S]*?```/g, '').matchAll(/^##\s+(.+?)\s*$/gm)].map(m => m[1].toLowerCase());
    if (sections.at(-1) !== 'what the skill outputs') notes.push(`${rel(readme)} should end with "## What the skill outputs", with examples (apps/mediamake/docs/item-readme.md)`);
  }
  for (const line of sourceChecks(skill.dir)) (line.problem ? problems : notes).push(line.problem ?? line.note);
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const file of walk(skill.dir)) {
    const size = fs.statSync(file).size;
    if (size > 1024 * 1024) notes.push(`${rel(file)} is ${(size / 1048576).toFixed(1)} MB: does it belong in a skill?`);
    if (size > 2 * 1024 * 1024 || !TEXT_FILE.test(file)) continue;
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, i) => {
      const at = `${rel(file)}:${i + 1}`;
      for (const p of lineProblems(line)) problems.push(`${at} ${p}`);
      if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(line) && !/noreply@|example\.(com|org)/.test(line)) notes.push(`${at} has an email address`);
    });
  }
  return { problems, notes: [...new Set(notes)] };
};

/** The registry (skills.json) as it is now: one entry per skill, keys left out when they have no value. */
export const registry = (skills = allSkills()) => {
  const entry = s => {
    const e = {
      name: s.name,
      title: s.title ?? humanize(s.name),
      summary: summary(s.description),
      description: decode(s.description),
      category: s.category,
      internal: s.internal || undefined,
      location: s.moved ? 'committed' : 'local',
      path: rel(s.dir),
      variantOf: s.variantOf,
      variantRef: s.variantRef,
      forkedFrom: s.forkedFrom,
      dependsOn: s.dependsOn.length ? s.dependsOn : undefined,
      mcps: s.mcps.length ? s.mcps : undefined,
      steps: s.steps.length ? s.steps.map(step => ({ ...step, ...(step.needs.some(deviceOnly) && { device: true }) })) : undefined,
      runsOn: runsOf(s.steps),
      upstream: s.upstream,
      version: s.version,
      readme: s.listing ? true : undefined,
      listing: s.listing && Object.keys(s.listing).length ? s.listing : undefined,
      ...folderSize(s.dir),
      // its page's file browser: its own files, and the engine and setup its SKILL.md names
      paths: folderPaths(s.dir),
      uses: codeUsed(s.dir).length ? codeUsed(s.dir) : undefined,
    };
    return Object.fromEntries(Object.entries(e).filter(([, v]) => v !== undefined && v !== ''));
  };
  return {
    schema: REGISTRY_SCHEMA,
    categories: CATEGORIES.map(({ id, prefix, suffix, about, internal }) => ({ id, ...(prefix && { prefix }), ...(suffix && { suffix }), about, ...(internal && { internal }) })),
    skills: skills.map(entry),
  };
};

/** Writes skills.json, the registry the site builds from (git ignores it: it is built, never committed). */
const index = () => {
  const reg = registry();
  fs.writeFileSync(REGISTRY, `${JSON.stringify(reg, null, 2)}\n`);
  if (!flags.includes('--quiet')) console.log(`✔ ${rel(REGISTRY)} (${reg.skills.length} skills)`);
};

/** Hook input from Claude Code: did this tool call touch a skill? */
const touchedSkills = () => {
  let input = {};
  try {
    input = JSON.parse(fs.readFileSync(0, 'utf8') || '{}');
  } catch {
    return false;
  }
  const t = input.tool_input ?? {};
  const where = `${t.file_path ?? ''} ${t.command ?? ''}`;
  return /\.claude\/skills|\.agents\/skills/.test(where);
};

/** Problems in any skill, as one message, or null. */
const leaks = () => {
  const found = allSkills().flatMap(s => checks(s).problems.map(p => `${s.name}: ${p}`));
  return found.length ? `Every skill is public, and these must not be committed:\n${found.map(f => `  ✖ ${f}`).join('\n')}\nUse a repo-relative path or an env var name instead.` : null;
};

/** Skills that would have a session edit them to log a lesson, as one message, or null. */
const lessonLogs = () => {
  const found = allSkills().flatMap(s => lessonProblems(s).map(p => `${s.name}: ${p}`));
  return found.length ? `Lessons go in the user's notes, never in a committed skill:\n${found.map(f => `  ✖ ${f}`).join('\n')}` : null;
};

/** Malformed MCP tables in any skill, as one message, or null. */
const mcpTables = () => {
  const found = allSkills().flatMap(s => s.mcpErrors.map(e => `${s.name}/${e}`));
  return found.length ? `These MCP tables can't be read (| MCP | Need | Used for | Without it |, need: ${NEEDS.join(' / ')}):\n${found.map(f => `  ✖ ${f}`).join('\n')}` : null;
};

/** Malformed run sheets in any skill, as one message, or null. */
const runSheets = () => {
  const found = allSkills().flatMap(s => s.stepErrors.map(e => `${s.name}/${e}`));
  return found.length ? `These run sheets can't be read (| Step | Needs | A person's yes | Safe to repeat | Without it |):\n${found.map(f => `  ✖ ${f}`).join('\n')}` : null;
};

const check = () => {
  const hook = flag('hook');
  if (hook === 'edit' && !touchedSkills()) return;
  const stale = [skillLinks(), leaks(), mcpTables(), runSheets(), lessonLogs()].filter(Boolean).join('\n') || null;
  if (!stale) {
    const sheets = allSkills().filter(s => s.hasRunSheet).length;
    return hook ? undefined : console.log(`✔ ${allSkills().length} skills: their own files (no links out), no keys, tokens or machine paths, MCP tables and run sheets readable (${sheets} with a run sheet), lessons in notes`);
  }
  if (hook === 'session') {
    // a note for Claude at the start of the session, and a line for the user
    return console.log(JSON.stringify({ systemMessage: `⚠ ${stale}`, hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: stale } }));
  }
  console.error(`⚠ ${stale}`);
  process.exit(hook === 'edit' ? 2 : 1);
};

const find = name => {
  const skill = everySkill().find(s => s.name === name);
  if (!skill) throw new Error(`No skill "${name}". Have: ${everySkill().map(s => s.name).join(', ')}`);
  return skill;
};

/**
 * Moves skills made as real folders in .claude/skills to .agents/skills and links them; one of yours
 * (in the workspace) is copied in, on the branch you are on (publish does it as a PR instead).
 */
const add = () => {
  const skills = flags.includes('--all') ? allSkills().filter(s => !s.moved) : [find(a1)];
  if (!skills.length) return console.log('✔ every skill is in .agents/skills already');
  let failed = false;
  for (const skill of skills) {
    if (skill.moved) throw new Error(`${skill.name} is in .agents/skills already`);
    const { problems: leaked, notes } = checks(skill);
    const problems = [...leaked, ...skill.mcpErrors, ...skill.stepErrors, ...(skill.hasRunSheet ? [] : [NO_RUN_SHEET]), ...lessonProblems(skill)];
    for (const p of problems) console.log(`✖ ${skill.name}: ${p}`);
    for (const n of notes) console.log(`⚠ ${skill.name}: ${n}`);
    if (problems.length) {
      failed = true;
      continue;
    }
    if (flags.includes('--dry-run')) {
      console.log(`✔ ${skill.name} can be added (dry run: nothing moved)`);
      continue;
    }
    const to = path.join(AGENTS, skill.name);
    if (fs.existsSync(to)) throw new Error(`${rel(to)} exists already`);
    fs.mkdirSync(AGENTS, { recursive: true });
    if (skill.own) copySkill(skill.dir, to);
    else fs.renameSync(skill.dir, to);
    fs.symlinkSync(path.relative(CLAUDE, to), path.join(CLAUDE, skill.name));
    console.log(`✔ ${skill.name}: ${rel(to)} ← ${rel(path.join(CLAUDE, skill.name))} (link)${skill.own ? `; your copy stays in use until this merges and you pull (then: node tools/skills.mjs tidy --yes)` : ''}`);
  }
  if (!flags.includes('--dry-run')) index();
  if (failed) throw new Error('Fix the ✖ lines, then run add again');
};

/** The last sentence of a description that keeps a log: where new feedback goes. */
export const NOTES_LINE = 'New user feedback goes in your notes (mm notes add), never in this file.';

const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 }).trim();

/**
 * A skill folder's files, without dotfiles, .theirs copies (media sync) or node_modules. A skill of
 * yours is often a link (the workspace links the skills of a space), so the folder it points to is
 * what is copied, never the link; and a skill that still holds a link is refused, since a link in the
 * repo is a path on this computer for everyone else.
 */
export const copySkill = (from, to) => {
  const real = fs.realpathSync(from);
  fs.cpSync(real, to, { recursive: true, filter: src => src === real || !(path.basename(src).startsWith('.') || src.endsWith('.theirs') || path.basename(src) === 'node_modules') });
  const links = linksIn(to);
  if (links.length) {
    fs.rmSync(to, { recursive: true, force: true });
    throw new Error(`${path.basename(to)} holds links (${links.map(l => path.relative(to, l)).join(', ')}): a skill in the repo holds its files. Replace them with the files, then publish again`);
  }
};

/** Every link under a folder (the folder itself included when it is one). */
const linksIn = dir => {
  const out = [];
  const walk = p => {
    const st = fs.lstatSync(p, { throwIfNoEntry: false });
    if (!st) return;
    if (st.isSymbolicLink()) return void out.push(p);
    if (st.isDirectory()) for (const name of fs.readdirSync(p)) walk(path.join(p, name));
  };
  walk(dir);
  return out;
};

/**
 * Committed links in .agents/skills (a skill there holds its files) and .claude/skills links that
 * don't point into .agents/skills, from git's own index (so it holds in CI too), as one message, or null.
 */
const skillLinks = () => {
  let listed;
  try {
    listed = git('ls-files', '-s', '--', '.agents/skills', '.claude/skills');
  } catch {
    return null;
  }
  const found = [];
  for (const line of listed.split('\n').filter(Boolean)) {
    const [meta, file] = line.split('\t');
    const [mode, sha] = meta.split(' ');
    if (mode !== '120000') continue;
    const target = git('cat-file', 'blob', sha);
    const parts = file.split('/');
    if (parts[0] === '.agents') found.push(`${file} is a link (to ${target}), not the skill's files`);
    else if (parts.length !== 3 || target !== `../../.agents/skills/${parts[2]}`) found.push(`${file} links to ${target}, not ../../.agents/skills/${parts[2]}`);
  }
  return found.length ? `A skill in the repo holds its files, and .claude/skills only links to them:\n${found.map(f => `  ✖ ${f}`).join('\n')}` : null;
};

const fork = () => {
  const base = find(a1);
  const name = a2;
  if (!name || !SKILL_NAME.test(name)) throw new Error('Usage: fork <base> <new-name> (lowercase words joined by -)');
  if (!name.startsWith(`${base.name}-`)) console.log(`⚠ a variant's name starts with its base's: ${base.name}-like-<ref> or ${base.name}-v<N>`);
  // yours, in the workspace, unless --repo puts it in this checkout (on a branch, for a PR)
  const inRepo = flags.includes('--repo');
  const to = inRepo ? path.join(AGENTS, name) : path.join(ownSkillsDir(), name);
  const taken = [path.join(AGENTS, name), path.join(CLAUDE, name), path.join(ownSkillsDir(), name), path.join(userSkillsDir(), name)].find(p => fs.lstatSync(p, { throwIfNoEntry: false }));
  if (taken) throw new Error(`${name} exists already (${taken.startsWith(ROOT) ? rel(taken) : tilde(taken)})`);
  let sha = null;
  try {
    sha = git('rev-parse', 'HEAD');
    if (!base.own && git('status', '--porcelain', '--', rel(base.dir))) console.log(`⚠ ${base.name} has changes that aren't committed: diff counts them as the variant's own until they are`);
  } catch {
    console.log('⚠ not a git checkout: no forked-from commit, so diff will have to guess the fork point');
  }
  fs.mkdirSync(path.dirname(to), { recursive: true });
  copySkill(base.dir, to);
  if (inRepo) fs.symlinkSync(path.relative(CLAUDE, to), path.join(CLAUDE, name));
  else linkOwn(name);
  const file = path.join(to, 'SKILL.md');
  const ref = flag('like') ?? name.replace(`${base.name}-`, '').replace(/^like-/, '');
  const today = new Date().toISOString().slice(0, 10);
  let text = fs.readFileSync(file, 'utf8');
  const [, fm, body] = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/) ?? [null, '', text];
  // a variant of a variant: its own lineage replaces the copied one
  let front = fm.replace(/^name:.*$/m, `name: ${name}`).replace(/^[ \t]+(variant-of|variant-ref|forked|forked-from):.*\n?/gm, '');
  // keep what the base does, drop its triggers ("Use when…"), so the variant never competes with it
  front = front.replace(/^description:\s*(.*)$/m, (_, d) => {
    const what = unquote(d).split(/\s+Use (?:when|this)\b/)[0].trim();
    const log = /mm notes add/.test(d) ? ` ${NOTES_LINE}` : '';
    return `description: Variant of ${base.name} in the style of ${ref}: <what is different, one sentence>. ${what} Use only when the user names this variant or asks for the ${ref} style; otherwise ${base.name}.${log}`;
  });
  const meta = `  variant-of: ${base.name}\n  forked: ${today}${sha ? `\n  forked-from: ${base.name}@${sha.slice(0, 12)}` : ''}`;
  front = /^metadata:\s*$/m.test(front) ? front.replace(/^metadata:\s*$/m, `metadata:\n${meta}`) : `${front}\nmetadata:\n${meta}`;
  const h1 = body.match(/^# .*$/m);
  const note = `\n\n> **Variant of \`${base.name}\`** (forked ${today}), modelled on **${ref}**. Everything below is ${base.name} as it was that day, plus what this variant changes. Improvements to ${base.name} don't flow in by themselves: port the ones that fit (\`node tools/skills.mjs diff ${name}\` shows them).\n\n## This variant\n\n<What is different from ${base.name} and why: pacing, devices, type, sound, the reference project's prefs.md rules that define the look.>\n`;
  let newBody = h1 ? body.replace(h1[0], `# ${name}${note}`) : `# ${name}${note}\n${body}`;
  // its notes are its own: `mm notes add <base>` → `mm notes add <variant>` (the base's notes stay
  // the base's, and `mm notes <variant>` shows both)
  newBody = newBody.replace(new RegExp(`(\\bmm notes(?: add| promote)? )${base.name}(?![\\w-])`, 'g'), `$1${name}`);
  fs.writeFileSync(file, `---\n${front}\n---\n${newBody}`);
  const from = `${base.name}${sha ? `@${sha.slice(0, 12)}` : ''}`;
  if (inRepo) {
    console.log(`✔ ${rel(to)} from ${from}; now fill in its description and "This variant"`);
    return index();
  }
  console.log(`✔ ${tilde(to)} from ${from}: yours, outside the repo, loaded by every new session through ${tilde(path.join(userSkillsDir(), name))}.`);
  console.log(`  Now fill in its description and "This variant". node tools/skills.mjs publish ${name} makes it public, as a PR.`);
};

/** Whether two skill folders hold the same files (dotfiles and .theirs copies aside). */
const sameFiles = (a, b) => {
  const walk = (root, d = root) =>
    fs.readdirSync(d, { withFileTypes: true }).flatMap(e => {
      if (e.name.startsWith('.') || e.name.endsWith('.theirs') || e.name === 'node_modules') return [];
      const abs = path.join(d, e.name);
      return e.isDirectory() ? walk(root, abs) : [path.relative(root, abs)];
    });
  const left = walk(a).sort();
  const right = walk(b).sort();
  return left.length === right.length && left.every((f, i) => f === right[i] && fs.readFileSync(path.join(a, f)).equals(fs.readFileSync(path.join(b, f))));
};

/**
 * One of your skills (or a loose folder in .claude/skills) into the repo as a pull request: a branch
 * from origin/main in a temporary worktree with it in .agents/skills, linked from .claude/skills and
 * (and, on a base from before skills.json was built, listed in it). Your copy stays in use until the PR
 * merges and you pull.
 */
const publish = () => {
  if (!a1) throw new Error('Usage: publish <name> [--yes --made="<production>" [--made-url=<link>]] [--no-push] [--base=main]');
  const skill = find(a1);
  if (skill.moved && !skill.own) throw new Error(`${skill.name} is in the repo already: change it on a branch and a PR`);
  if (allSkills().some(s => s.name === skill.name && s.moved)) throw new Error(`the repo has ${skill.name} already: node tools/skills.mjs tidy drops your copy when they are the same`);
  const { problems: leaked, notes } = checks(skill);
  const problems = [...leaked, ...skill.mcpErrors, ...skill.stepErrors, ...(skill.hasRunSheet ? [] : [NO_RUN_SHEET]), ...lessonProblems(skill)];
  for (const p of problems) console.log(`✖ ${skill.name}: ${p}`);
  for (const n of notes) console.log(`⚠ ${skill.name}: ${n}`);
  if (problems.length) throw new Error('Fix the ✖ lines, then publish again');
  const base = flag('base') ?? 'main';
  const push = !flags.includes('--no-push');
  const what = skill.variantOf ? `a variant of ${skill.variantOf}` : 'a new skill';
  // the rule: a skill is published with the finished production that was made with it
  const made = flag('made')?.trim();
  const madeUrl = flag('made-url')?.trim();
  if (madeUrl && !/^https?:\/\/\S+$/.test(madeUrl)) throw new Error(`--made-url is the production's link (https://…), not "${madeUrl}"`);
  if (madeUrl && !made) throw new Error('--made-url needs --made="<the production\'s title>" with it');
  const madeLine = made ? `${made}${madeUrl ? ` (${madeUrl})` : ''}` : '';
  if (!flags.includes('--yes')) {
    console.log(`${skill.name} (${what}, ${skill.own ? `yours, in ${tilde(skill.dir)}` : rel(skill.dir)}) can be published.`);
    console.log(`A dry run, nothing changed. With --yes: a branch from origin/${base} in a temporary worktree (this checkout stays as it is) with it in .agents/skills/${skill.name}, linked from .claude/skills, one commit${push ? ', pushed, and a pull request (gh) or its link' : ', kept here'}.`);
    console.log('Every skill in the repo is public on GitHub: read it for anything private first (mm-publish-item).');
    console.log(made ? `Made with it: ${madeLine}` : `No production named: an admin or a Cohort member need not name one (--made="<its title>" [--made-url=<its link>] when there is one; never make one up).`);
    return;
  }
  const r = openPr({
    repo: ROOT,
    base,
    push,
    branch: `skill/${skill.name}-${stamp()}`,
    title: `skill(${skill.name}): ${what}`,
    message: `Published from ${skill.own ? 'the workspace' : '.claude/skills'} with \`node tools/skills.mjs publish\`.`,
    body: [
      `**${skill.name}**, ${what}, published with \`node tools/skills.mjs publish\`.`,
      '',
      decode(skill.description),
      '',
      '## Made with this',
      '',
      ...(made ? [`${RULE} The finished production made with it:`, '', `- ${madeUrl ? `[${made}](${madeUrl})` : made}`] : ['- None named: a maintainer published it (admins and Cohort members need not name one).']),
    ].join('\n'),
    change: wt => {
      const to = path.join(wt, '.agents', 'skills', skill.name);
      if (fs.existsSync(to)) throw new Error(`origin/${base} has ${skill.name} already`);
      copySkill(skill.dir, to);
      const links = path.join(wt, '.claude', 'skills');
      fs.mkdirSync(links, { recursive: true });
      fs.symlinkSync(path.relative(links, to), path.join(links, skill.name));
      const paths = [`.agents/skills/${skill.name}`, `.claude/skills/${skill.name}`];
      // a base that still commits the generated index (before it was built instead) gets it updated
      const generated = ['SKILLS.md', 'skills.json'].filter(f => fs.existsSync(path.join(wt, f)));
      if (generated.length) {
        const ix = spawnSync(process.execPath, [path.join(wt, 'tools', 'skills.mjs'), 'index'], { cwd: wt, encoding: 'utf8' });
        if (ix.status !== 0) throw new Error(`skills.mjs index: ${ix.stderr.trim()}`);
      }
      return [...paths, ...generated];
    },
  });
  console.log(`✔ ${skill.name} on ${r.branch} (${r.commit.slice(0, 10)})`);
  if (r.pr) console.log(`  pull request: ${r.pr}`);
  else if (r.compare) console.log(`  open the pull request: ${r.compare}`);
  else if (!r.pushed) console.log(`  not pushed: git push -u origin ${r.branch}, then open a pull request`);
  console.log(`  Your copy stays in use until it merges and you pull; then node tools/skills.mjs tidy --yes drops it.`);
  console.log(made ? `  It enters as Beta. Once merged, an admin marks it Ready with that production (catalog_set_readiness, or npm run catalog -- ready skill/${skill.name} --proof "${made}"${madeUrl ? ` --url ${madeUrl}` : ''}), which shows on its page as "Made with this".` : `  It enters as Beta. Once merged, an admin can mark it Ready on its release page.`);
};

/**
 * Housekeeping for your own skills (a dry run without --yes): drop a copy the repo has now with the
 * same files, link ones ~/.claude/skills doesn't load, remove links there that point at nothing in
 * the workspace, and keep loose folders in .claude/skills (not committed) as yours in the workspace.
 */
export const tidySteps = () => {
  const notes = [];
  const repo = new Map(allSkills().filter(s => s.moved).map(s => [s.name, s]));
  const steps = [];
  for (const own of ownSkills()) {
    const pub = repo.get(own.name);
    if (!pub) {
      if (!own.linked) steps.push({ what: `link ${tilde(path.join(userSkillsDir(), own.name))} → ${tilde(own.dir)}, so sessions load it`, run: () => linkOwn(own.name) });
      continue;
    }
    if (!sameFiles(own.dir, pub.dir)) {
      notes.push(`${own.name}: the repo has it and your copy differs, so sessions load yours. Compare: diff -r ${tilde(own.dir)} ${rel(pub.dir)}`);
      continue;
    }
    steps.push({
      what: `drop your copy of ${own.name}: the repo has the same files (sessions load the repo's)`,
      run: () => {
        if (own.linked) fs.unlinkSync(path.join(userSkillsDir(), own.name));
        fs.rmSync(own.dir, { recursive: true, force: true });
      },
    });
  }
  const users = userSkillsDir();
  for (const name of fs.existsSync(users) ? fs.readdirSync(users) : []) {
    const link = path.join(users, name);
    const st = fs.lstatSync(link, { throwIfNoEntry: false });
    if (!st?.isSymbolicLink() || fs.existsSync(link)) continue;
    const target = path.resolve(users, fs.readlinkSync(link));
    if (target.startsWith(ownSkillsDir() + path.sep)) steps.push({ what: `remove ${tilde(link)}: it points at ${tilde(target)}, which is gone`, run: () => fs.unlinkSync(link) });
  }
  for (const loose of allSkills().filter(s => !s.moved)) {
    const to = path.join(ownSkillsDir(), loose.name);
    if (fs.existsSync(to)) {
      notes.push(`${loose.name}: a loose folder in .claude/skills and yours in the workspace both exist; keep one`);
      continue;
    }
    steps.push({
      what: `keep ${loose.name} as yours: ${rel(loose.dir)} → ${tilde(to)}, linked in ${tilde(users)}`,
      run: () => {
        fs.mkdirSync(path.dirname(to), { recursive: true });
        copySkill(loose.dir, to);
        fs.rmSync(loose.dir, { recursive: true, force: true });
        linkOwn(loose.name);
      },
    });
  }
  return { steps, notes };
};

const tidy = () => {
  const yes = flags.includes('--yes');
  const { steps, notes } = tidySteps();
  for (const n of notes) console.log(`⚠ ${n}`);
  if (!steps.length) return console.log('✔ nothing to tidy');
  for (const st of steps) {
    if (yes) st.run();
    console.log(`${yes ? '✔' : '·'} ${st.what}`);
  }
  if (!yes) console.log('A dry run: node tools/skills.mjs tidy --yes does it.');
};

/**
 * Where a variant was forked: `forked-from: <base>@<commit>`, else the commit that first added it
 * (a variant made before forked-from existed), else HEAD for one not committed yet.
 */
const forkPoint = variant => {
  const [, sha] = variant.forkedFrom?.match(/@([0-9a-f]{7,40})$/i) ?? [];
  if (sha) return { sha: git('rev-parse', `${sha}^{commit}`), guessed: false };
  const added = git('log', '--diff-filter=A', '--format=%H', '--', `.agents/skills/${variant.name}/SKILL.md`, `.claude/skills/${variant.name}/SKILL.md`).split('\n').filter(Boolean);
  return { sha: added.at(-1) ?? git('rev-parse', 'HEAD'), guessed: true };
};

/** `git diff --no-index` between two folders: numstat totals and the patch (labelled a/<left>, b/<right>). */
const diffDirs = (cwd, left, right, patch) => {
  const run = extra => spawnSync('git', ['diff', '--no-index', ...extra, left, right], { cwd, encoding: 'utf8', maxBuffer: 1 << 28 }).stdout ?? '';
  let files = 0;
  let added = 0;
  let removed = 0;
  for (const line of run(['--numstat']).split('\n').filter(Boolean)) {
    const [a, r] = line.split('\t');
    files++;
    added += Number(a) || 0;
    removed += Number(r) || 0;
  }
  return { files, added, removed, stat: files ? run(['--stat=100']) : '', patch: patch && files ? run([]) : '' };
};

/** What a variant changed against its base at the fork, and what the base changed since. */
const drift = (variant, { patch = false } = {}) => {
  if (!variant.variantOf) throw new Error(`${variant.name} isn't a variant (no metadata.variant-of)`);
  const base = find(variant.variantOf);
  const { sha, guessed } = forkPoint(variant);
  const short = sha.slice(0, 12);
  const at = [`.agents/skills/${base.name}`, `.claude/skills/${base.name}`].find(p => spawnSync('git', ['cat-file', '-e', `${sha}:${p}/SKILL.md`], { cwd: ROOT }).status === 0);
  if (!at) throw new Error(`${base.name} isn't in git at ${short}, the fork point of ${variant.name}`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'skills-diff-'));
  try {
    // the base as it was at the fork, and both skills as they are now, side by side
    const then = `${base.name}@${short}`;
    fs.mkdirSync(path.join(tmp, 'x'));
    execFileSync('tar', ['-x', '-C', path.join(tmp, 'x')], { input: execFileSync('git', ['archive', '--format=tar', sha, at], { cwd: ROOT, maxBuffer: 1 << 28 }) });
    fs.renameSync(path.join(tmp, 'x', at), path.join(tmp, then));
    fs.cpSync(variant.dir, path.join(tmp, variant.name), { recursive: true });
    fs.cpSync(base.dir, path.join(tmp, base.name), { recursive: true });
    const own = diffDirs(tmp, then, variant.name, patch);
    const upstream = diffDirs(tmp, then, base.name, patch);
    const commits = Number(git('rev-list', '--count', `${sha}..HEAD`, '--', `.agents/skills/${base.name}`, `.claude/skills/${base.name}`)) || 0;
    const date = git('show', '-s', '--format=%cs', sha);
    return { skill: variant.name, base: base.name, from: `${base.name}@${short}`, date, guessed, own, upstream: { commits, ...upstream } };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
};

const diff = () => {
  const json = flags.includes('--json');
  const numbers = d => ({ ...d, own: { files: d.own.files, added: d.own.added, removed: d.own.removed }, upstream: { commits: d.upstream.commits, files: d.upstream.files, added: d.upstream.added, removed: d.upstream.removed } });
  if (flags.includes('--all')) {
    const skills = allSkills();
    const all = skills.filter(s => s.variantOf && skills.some(b => b.name === s.variantOf)).map(s => numbers(drift(s)));
    if (json) return console.log(JSON.stringify(all, null, 2));
    for (const d of all) console.log(`${d.skill}: its own changes ${d.own.files} files (+${d.own.added} −${d.own.removed}); ${d.base} since ${d.from}${d.guessed ? ' (guessed)' : ''}: ${d.upstream.commits} commits, ${d.upstream.files} files (+${d.upstream.added} −${d.upstream.removed})`);
    return;
  }
  if (!a1) throw new Error('Usage: diff <variant> [--stat] [--json], or diff --all [--json]');
  const d = drift(find(a1), { patch: !json && !flags.includes('--stat') });
  if (json) return console.log(JSON.stringify(numbers(d), null, 2));
  const counts = c => `${c.files} file${c.files === 1 ? '' : 's'}, +${c.added} −${c.removed}`;
  console.log(`${d.skill} · variant of ${d.base}, forked at ${d.from} (${d.date})${d.guessed ? ', guessed from the commit that added it (no forked-from)' : ''}\n`);
  console.log(`What ${d.skill} changed against ${d.from}: ${d.own.files ? counts(d.own) : 'nothing'}`);
  if (d.own.stat) console.log(d.own.stat);
  console.log(`What ${d.base} changed since: ${d.upstream.files ? `${d.upstream.commits} commit${d.upstream.commits === 1 ? '' : 's'}, ${counts(d.upstream)}` : 'nothing'}${d.upstream.files ? ' (port the ones that fit)' : ''}`);
  if (d.upstream.stat) console.log(d.upstream.stat);
  if (d.own.patch) console.log(`\n── ${d.skill} against ${d.from} ──\n\n${d.own.patch}`);
  if (d.upstream.patch) console.log(`\n── ${d.base} since ${d.from} ──\n\n${d.upstream.patch}`);
};

const main = () => {
  const commands = { list, add, publish, fork, diff, index, check, tidy };
  const run = commands[cmd];
  if (!run) {
    console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, ''));
    process.exit(cmd ? 1 : 0);
  }
  run();
};

// a command (node tools/skills.mjs …); the media CLI imports frontmatter and checks without running one
if (process.argv[1] && fs.realpathSync(path.resolve(process.argv[1])) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  try {
    main();
  } catch (err) {
    console.error(`✖ ${err.message}`);
    process.exit(1);
  }
}
