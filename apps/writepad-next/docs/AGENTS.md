# Agents: MCP and CLI

Everything an agent can do is one list of **operations** in `lib/server/operations.ts`. The MCP endpoint, the HTTP
endpoint `/api/ops/<name>` and the CLI all run that same list, which calls the same services as the web app. So the rules
are never copied: your projects only, safe paths, strict input, version-checked writes, history that records an *agent* as
the author.

Deliberately **not** offered to agents: deleting anything, managing tokens or AI keys, calling an AI provider.

## Get a token

Sign in, open `/settings`, "Access tokens", create one. It is shown once (only a hash is stored), looks like `wp_...`, and can be
revoked there. A token acts as you; treat it like a password. A token cannot create or revoke tokens.

## The operations

| Operation | Does | Writes |
|---|---|---|
| `list_projects` | your projects | |
| `create_project` | new project from `blank`, `novel` or `album` | yes |
| `get_tree` | every folder/document (ids, paths, types, roles, versions) and the project settings | |
| `list_nodes` | what is in a folder (`recursive` for everything below) | |
| `create_folder`, `create_document` | create (parent folders are created too) | yes |
| `read_document` | text and `version`; by `path` or `nodeId` | |
| `update_document` | replace text; **needs `baseVersion`** | yes |
| `move_node` | rename or move a document or a folder | yes |
| `create_variation` | copy a document beside the original to keep an alternative | yes |
| `mark_final` | mark a variation as the final one of its folder (clears the mark on its siblings; keeps a revision named "Final"); `final:false` removes it | yes |
| `compare_documents` | word-level comparison of two documents (e.g. two variations) | |
| `search` | names and text | |
| `get_context` | the background an AI would be given (always-roles first, then relevant), no AI call | |
| `list_revisions`, `read_revision`, `compare_revisions` | history of one document | |
| `create_revision` | snapshot now, optionally labelled | yes |
| `restore_revision` | old text becomes the new current version; nothing is removed | yes |

*Revision* = the automatic history of one document. *Variation* = a separate sibling document you keep on purpose.

### Writing safely

`read_document` gives a `version`. `update_document` must send it back as `baseVersion`. If someone (or another agent) saved in
between, independent changes are merged and the result is returned; overlapping changes get a `version_conflict` error that
includes the current text, and **nothing is overwritten**. Read again, redo your change on the new text, and retry.

## MCP

`POST /api/mcp`, JSON-RPC 2.0, `Authorization: Bearer wp_...`. Methods: `initialize`, `ping`, `tools/list`, `tools/call`
(notifications are accepted). One message per request (no batches, no server-sent stream: `GET` answers 405).
Cookie sessions are refused. A request with an `Origin` we do not know is refused (protection against web pages).
Errors from a tool come back as a tool result with `isError: true` and `{ "error": { "code", "message", "details" } }`.

Claude Code:

```bash
claude mcp add --transport http writepad http://localhost:3100/api/mcp --header "Authorization: Bearer wp_..."
```

Any other client: point it at the URL with that header. Quick manual check:

```bash
curl -s http://localhost:3100/api/mcp -H "authorization: Bearer $WRITEPAD_TOKEN" -H "content-type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_projects","arguments":{}}}'
```

Limits: one request body up to about 2.6 MB, 240 write-class requests per minute per user.

## CLI

`cli/writepad.mjs`, Node 20+, no dependencies. `package.json` also declares it as the `writepad` command.

```bash
node cli/writepad.mjs login --url http://localhost:3100 --token wp_...    # checks the token, then saves it (file mode 600)
# or: set WRITEPAD_URL and WRITEPAD_TOKEN
node cli/writepad.mjs help
```

Output is JSON on stdout (`cat` prints the text itself); errors are JSON on stderr. Exit codes: `0` ok, `1` error, `2` usage,
`3` version conflict. A project can be given by id (`prj_...`) or exact name. Example session:

```bash
writepad projects
writepad tree "My Novel"
writepad ls "My Novel" "Books/Book 1"
writepad cat "My Novel" "Books/Book 1/Chapter 1.md" --json            # note "version"
writepad write "My Novel" "Books/Book 1/Chapter 1.md" --base 3 --file chapter.md --note "tightened opening"
writepad search "My Novel" lighthouse
writepad context "My Novel" "the keeper climbs the stair"
writepad revisions "My Novel" "Books/Book 1/Chapter 1.md"
writepad snapshot "My Novel" "Books/Book 1/Chapter 1.md" --label "Draft 2"
writepad diff "My Novel" "Books/Book 1/Chapter 1.md" <revisionId>
writepad restore "My Novel" "Books/Book 1/Chapter 1.md" <revisionId> --base 4
writepad variation "My Novel" "Books/Book 1/Chapter 1.md"
writepad call get_tree --input '{"projectId":"prj_..."}'               # any operation, directly
```

The CLI holds no business rules: each command is one `POST /api/ops/<name>`. `writepad ops` prints every operation with its JSON Schema.

## Adding an operation

Add it to `OPERATIONS` in `lib/server/operations.ts` with a strict zod input, an output schema, and a `run` that calls an existing
service. It appears in MCP, `/api/ops` and `writepad call` at once. Add a cross-user case to `tests/agents.test.ts` (that test fails
if an operation with a `projectId` has none).
