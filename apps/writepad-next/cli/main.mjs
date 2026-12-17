// Writepad CLI: lets people and AI agents work with Writepad without the browser.
//
// It holds NO business rules. Every command is one call to the server's shared operations
// (POST /api/ops/<name>), the same list the MCP endpoint serves, so ownership, version checks,
// path rules and limits are enforced by the server exactly as for the web app.
//
// Output is JSON on stdout (except `cat`, which prints the document text). Errors are JSON on
// stderr. Exit codes: 0 ok, 1 error, 2 wrong usage, 3 version conflict (the document changed).
// Needs only Node 20 or newer. No dependencies.
import { parseArgs } from 'node:util';
import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const HELP = `writepad: work with Writepad from the terminal or an AI agent

Setup
  writepad login --url <https://host> --token <wp_...>   save the server and a personal access token
                                                       (or set WRITEPAD_URL and WRITEPAD_TOKEN)
Projects and structure
  writepad projects                                   list your projects
  writepad project-create <name> [--template novel|album|blank] [--description <text>]
  writepad tree <project>                             every folder and document (no text)
  writepad ls <project> [folder] [-r]                 what is inside a folder (-r: everything below)
  writepad mkdir <project> <path>
  writepad new <project> <path> [--file <f> | --stdin | --text <t>]
  writepad mv <project> <from> <to>
Documents
  writepad cat <project> <path>                       the document text (add --json for version and hash)
  writepad write <project> <path> --base <version> (--file <f> | --stdin | --text <t>) [--note <t>]
                                                      replace the text; never overwrites newer changes
  writepad variation <project> <path>                 copy a document to keep an alternative version
  writepad final <project> <path> [--unset]            mark a variation as the final one in its folder (or remove the mark)
  writepad compare <project> <pathA> <pathB>          compare two documents (e.g. two variations)
Finding things
  writepad search <project> <query>
  writepad context <project> <text> [--exclude <docId>] [--budget <chars>]
History
  writepad revisions <project> <path>
  writepad revision <project> <path> <revisionId>     the text of one revision
  writepad snapshot <project> <path> [--label <name>] [--note <t>]
  writepad diff <project> <path> <revisionId> [--to <revisionId>]    (default: against the current text)
  writepad restore <project> <path> <revisionId> --base <version>
Anything else
  writepad ops                                        every operation with its input schema
  writepad call <operation> [--input '<json>']        run any operation directly

<project> is a project id (prj_...) or its exact name. A path is "Folder/Sub/Doc.md".
Exit codes: 0 ok, 1 error, 2 usage, 3 version conflict.
`;

class Usage extends Error {}

const configPath = (env) => join(env.WRITEPAD_CONFIG_DIR || join(homedir(), '.writepad'), 'config.json');

function loadConfig(env) {
  let saved = {};
  try { saved = JSON.parse(readFileSync(configPath(env), 'utf8')); } catch { /* none yet */ }
  const url = (env.WRITEPAD_URL || saved.url || '').replace(/\/+$/, '');
  const token = env.WRITEPAD_TOKEN || saved.token || '';
  return { url, token };
}

async function api(io, cfg, method, path, body) {
  if (!cfg.url || !cfg.token) throw new Usage('Not set up. Run: writepad login --url <https://host> --token <wp_...>');
  const res = await io.fetch(`${cfg.url}${path}`, {
    method,
    headers: { authorization: `Bearer ${cfg.token}`, 'content-type': 'application/json', 'user-agent': 'writepad-cli' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let payload;
  try { payload = await res.json(); } catch { payload = { ok: false, error: { code: 'bad_response', message: `Unexpected response (HTTP ${res.status})` } }; }
  if (!res.ok || payload.ok === false) {
    const e = payload.error ?? { code: 'error', message: `HTTP ${res.status}` };
    throw Object.assign(new Error(e.message), { code: e.code, details: e.details, status: res.status });
  }
  return payload.data;
}
const run = (io, cfg, op, input = {}) => api(io, cfg, 'POST', `/api/ops/${op}`, input);

/** A project argument may be an id or an exact (case-insensitive) name. */
async function projectId(io, cfg, ref) {
  if (!ref) throw new Usage('Missing <project>');
  if (/^prj_[A-Za-z0-9_-]+$/.test(ref)) return ref;
  const { projects } = await run(io, cfg, 'list_projects');
  const hits = projects.filter((p) => p.name.toLowerCase() === ref.toLowerCase());
  if (hits.length === 1) return hits[0].id;
  throw Object.assign(new Error(hits.length ? `More than one project is named "${ref}"; use its id` : `No project named "${ref}"`), { code: hits.length ? 'ambiguous_project' : 'not_found' });
}

async function textInput(io, v) {
  const given = [v.file !== undefined, v.stdin, v.text !== undefined].filter(Boolean).length;
  if (given !== 1) throw new Usage('Give exactly one of --file, --stdin or --text');
  if (v.file !== undefined) return io.readFile(v.file);
  if (v.text !== undefined) return v.text;
  return io.readStdin();
}

const need = (pos, n, usage) => { if (pos.length < n || pos.slice(0, n).some((x) => !x)) throw new Usage(`Usage: writepad ${usage}`); };
const num = (s, what) => { const n = Number(s); if (!Number.isInteger(n) || n < 1) throw new Usage(`${what} must be a whole number of 1 or more`); return n; };
const print = (io, value) => io.out(JSON.stringify(value, null, 2) + '\n');

const OPTIONS = {
  url: { type: 'string' }, token: { type: 'string' }, template: { type: 'string' }, description: { type: 'string' },
  file: { type: 'string' }, stdin: { type: 'boolean' }, text: { type: 'string' }, base: { type: 'string' }, note: { type: 'string' },
  label: { type: 'string' }, to: { type: 'string' }, exclude: { type: 'string' }, budget: { type: 'string' }, input: { type: 'string' },
  recursive: { type: 'boolean', short: 'r' }, unset: { type: 'boolean' }, json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
};

/**
 * @param {string[]} argv arguments after the program name
 * @param {Record<string, string | undefined>} [env]
 * @param {Record<string, any>} [io] injectable fetch/stdout/stderr/file access (the tests use it)
 * @returns {Promise<number>} the exit code
 */
export async function main(argv, env = process.env, io = {}) {
  io = {
    fetch: globalThis.fetch,
    out: (s) => process.stdout.write(s), err: (s) => process.stderr.write(s),
    readFile: (f) => readFileSync(f, 'utf8'),
    readStdin: async () => { const chunks = []; for await (const c of process.stdin) chunks.push(c); return Buffer.concat(chunks).toString('utf8'); },
    ...io,
  };
  try {
    let parsed;
    try { parsed = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true, strict: true }); }
    catch (e) { throw new Usage(e.message); }
    const { values: v, positionals: pos } = parsed;
    const [cmd, ...a] = pos;
    if (!cmd || v.help || cmd === 'help') { io.out(HELP); return cmd || v.help ? 0 : 2; }

    if (cmd === 'login') {
      if (!v.url || !v.token) throw new Usage('Usage: writepad login --url <https://host> --token <wp_...>');
      const cfg = { url: v.url.replace(/\/+$/, ''), token: v.token };
      if (!/^https?:\/\//.test(cfg.url)) throw new Usage('--url must start with http:// or https://');
      if (!/^wp_[A-Za-z0-9_-]{20,100}$/.test(cfg.token)) throw new Usage('That does not look like a Writepad token (wp_...). Create one under Settings.');
      const { projects } = await run(io, cfg, 'list_projects'); // proves the token works before saving it
      const dir = env.WRITEPAD_CONFIG_DIR || join(homedir(), '.writepad');
      if (!existsSync(dir)) mkdirSync(dir, { recursive: true, mode: 0o700 });
      writeFileSync(configPath(env), JSON.stringify(cfg), { mode: 0o600 });
      try { chmodSync(configPath(env), 0o600); } catch { /* not supported on this system */ }
      print(io, { ok: true, url: cfg.url, projects: projects.length, savedTo: configPath(env) });
      return 0;
    }

    const cfg = loadConfig(env);
    const P = (ref) => projectId(io, cfg, ref);
    switch (cmd) {
      case 'ops': print(io, (await api(io, cfg, 'GET', '/api/ops')).operations); break;
      case 'call': {
        need(a, 1, 'call <operation> [--input \'<json>\']');
        let input = {};
        if (v.input !== undefined) { try { input = JSON.parse(v.input); } catch { throw new Usage('--input must be valid JSON'); } }
        print(io, await run(io, cfg, a[0], input)); break;
      }
      case 'projects': print(io, (await run(io, cfg, 'list_projects')).projects); break;
      case 'project-create': need(a, 1, 'project-create <name> [--template t]'); print(io, await run(io, cfg, 'create_project', { name: a[0], template: v.template, description: v.description })); break;
      case 'tree': need(a, 1, 'tree <project>'); print(io, await run(io, cfg, 'get_tree', { projectId: await P(a[0]) })); break;
      case 'ls': need(a, 1, 'ls <project> [folder] [-r]'); print(io, (await run(io, cfg, 'list_nodes', { projectId: await P(a[0]), folder: a[1] ?? '', recursive: !!v.recursive })).nodes); break;
      case 'mkdir': need(a, 2, 'mkdir <project> <path>'); print(io, await run(io, cfg, 'create_folder', { projectId: await P(a[0]), path: a[1] })); break;
      case 'new': {
        need(a, 2, 'new <project> <path> [--file f | --stdin | --text t]');
        const any = v.file !== undefined || v.stdin || v.text !== undefined;
        print(io, await run(io, cfg, 'create_document', { projectId: await P(a[0]), path: a[1], content: any ? await textInput(io, v) : '' })); break;
      }
      case 'mv': need(a, 3, 'mv <project> <from> <to>'); print(io, await run(io, cfg, 'move_node', { projectId: await P(a[0]), from: a[1], to: a[2] })); break;
      case 'cat': {
        need(a, 2, 'cat <project> <path>');
        const d = await run(io, cfg, 'read_document', { projectId: await P(a[0]), path: a[1] });
        if (v.json) print(io, d); else io.out(d.content);
        break;
      }
      case 'write': {
        need(a, 2, 'write <project> <path> --base <version> (--file f | --stdin | --text t)');
        if (v.base === undefined) throw new Usage('--base <version> is required (the version you read); Writepad never overwrites blindly. See: writepad cat <project> <path> --json');
        print(io, await run(io, cfg, 'update_document', { projectId: await P(a[0]), path: a[1], content: await textInput(io, v), baseVersion: num(v.base, '--base'), note: v.note })); break;
      }
      case 'final': need(a, 2, 'final <project> <path> [--unset]'); print(io, await run(io, cfg, 'mark_final', { projectId: await P(a[0]), path: a[1], final: !v.unset })); break;
      case 'compare': need(a, 3, 'compare <project> <pathA> <pathB>'); print(io, await run(io, cfg, 'compare_documents', { projectId: await P(a[0]), a: { path: a[1] }, b: { path: a[2] } })); break;
      case 'variation': need(a, 2, 'variation <project> <path>'); print(io, await run(io, cfg, 'create_variation', { projectId: await P(a[0]), path: a[1] })); break;
      case 'search': need(a, 2, 'search <project> <query>'); print(io, (await run(io, cfg, 'search', { projectId: await P(a[0]), query: a.slice(1).join(' ') })).hits); break;
      case 'context': {
        need(a, 2, 'context <project> <text> [--exclude id] [--budget n]');
        print(io, await run(io, cfg, 'get_context', { projectId: await P(a[0]), query: a.slice(1).join(' '), excludeNodeId: v.exclude, budgetChars: v.budget ? num(v.budget, '--budget') : undefined })); break;
      }
      case 'revisions': need(a, 2, 'revisions <project> <path>'); print(io, (await run(io, cfg, 'list_revisions', { projectId: await P(a[0]), path: a[1] })).revisions); break;
      case 'revision': need(a, 3, 'revision <project> <path> <revisionId>'); { const r = await run(io, cfg, 'read_revision', { projectId: await P(a[0]), path: a[1], revisionId: a[2] }); if (v.json) print(io, r); else io.out(r.content); } break;
      case 'snapshot': need(a, 2, 'snapshot <project> <path> [--label name]'); print(io, await run(io, cfg, 'create_revision', { projectId: await P(a[0]), path: a[1], label: v.label, note: v.note })); break;
      case 'diff': need(a, 3, 'diff <project> <path> <revisionId> [--to id]'); print(io, await run(io, cfg, 'compare_revisions', { projectId: await P(a[0]), path: a[1], from: a[2], to: v.to ?? 'current' })); break;
      case 'restore': {
        need(a, 3, 'restore <project> <path> <revisionId> --base <version>');
        if (v.base === undefined) throw new Usage('--base <version> is required (the version you last read)');
        print(io, await run(io, cfg, 'restore_revision', { projectId: await P(a[0]), path: a[1], revisionId: a[2], baseVersion: num(v.base, '--base') })); break;
      }
      default: throw new Usage(`Unknown command: ${cmd}. Run: writepad help`);
    }
    return 0;
  } catch (e) {
    if (e instanceof Usage) { io.err(JSON.stringify({ error: { code: 'usage', message: e.message } }) + '\n'); return 2; }
    io.err(JSON.stringify({ error: { code: e.code ?? 'error', message: e.message, details: e.details } }) + '\n');
    return e.code === 'version_conflict' ? 3 : 1;
  }
}
