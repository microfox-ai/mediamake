import { z } from 'zod';
import { defineRoute } from '@/lib/server/route';
import { makeCtx } from '@/lib/server/ctx';
import { AppError, unauthorized } from '@/lib/server/errors';
import { describeOperations, findOperation, runOperation } from '@/lib/server/operations';

/**
 * MCP (Model Context Protocol) over Streamable HTTP, JSON responses only: one JSON-RPC message
 * per POST. Tools are the shared operations (lib/server/operations.ts), so every rule that
 * applies to the UI and the CLI applies here too. Authentication is a personal access token
 * (Authorization: Bearer wp_...); cookie sessions are refused so a web page can never drive it.
 */
const PROTOCOL = '2025-06-18';
const SUPPORTED = [PROTOCOL, '2025-03-26', '2024-11-05'];
const CODES = { invalidRequest: -32600, methodNotFound: -32601, invalidParams: -32602, internal: -32603 } as const;

const request = z.strictObject({
  jsonrpc: z.literal('2.0'),
  id: z.union([z.string().max(200), z.number()]).optional(),
  method: z.string().max(100),
  params: z.record(z.string(), z.unknown()).optional(),
});
const response = z.looseObject({ jsonrpc: z.literal('2.0'), id: z.union([z.string(), z.number(), z.null()]) }).nullable();

const ok = (id: string | number, result: unknown) => ({ jsonrpc: '2.0' as const, id, result });
const fail = (id: string | number | null, code: number, message: string) => ({ jsonrpc: '2.0' as const, id, error: { code, message } });
const toolText = (value: unknown, isError = false) => ({ content: [{ type: 'text', text: JSON.stringify(value) }], isError });

export const POST = defineRoute({
  rawJson: true,
  rate: 'write',
  maxBodyBytes: 2_600_000,
  body: request,
  output: response,
  handler: async ({ req, principal, body }) => {
    if (principal.via !== 'token') throw unauthorized('MCP needs a personal access token (Authorization: Bearer wp_...)');
    // DNS-rebinding guard from the MCP transport rules: a browser page that sends an Origin we do not know is refused.
    const origin = req.headers.get('origin');
    if (origin) {
      const allowed = new Set((process.env.WRITEPAD_ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean));
      allowed.add(new URL(req.url).origin);
      if (!allowed.has(origin)) throw new AppError(403, 'bad_origin', 'Origin not allowed');
    }
    const { id, method, params } = body;
    if (id === undefined) return null; // a notification (for example notifications/initialized): nothing to answer
    switch (method) {
      case 'initialize': {
        const asked = typeof params?.protocolVersion === 'string' ? params.protocolVersion : '';
        return ok(id, {
          protocolVersion: SUPPORTED.includes(asked) ? asked : PROTOCOL,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'writepad', title: 'Writepad', version: '0.1.0' },
          instructions: 'Writepad is a Markdown writing workspace. Start with list_projects, then get_tree. read_document returns a version; update_document needs it as baseVersion, and never overwrites newer changes.',
        });
      }
      case 'ping': return ok(id, {});
      case 'tools/list': return ok(id, { tools: describeOperations().map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema, annotations: { readOnlyHint: !t.write, destructiveHint: false } })) });
      case 'tools/call': {
        const name = typeof params?.name === 'string' ? params.name : '';
        if (!findOperation(name)) return fail(id, CODES.invalidParams, `Unknown tool: ${name.slice(0, 60)}`);
        const args = params?.arguments;
        if (args !== undefined && (typeof args !== 'object' || args === null || Array.isArray(args))) return fail(id, CODES.invalidParams, 'arguments must be an object');
        try {
          return ok(id, toolText(await runOperation(makeCtx(principal), name, args ?? {}, { agent: 'mcp' })));
        } catch (e) {
          if (e instanceof AppError) return ok(id, toolText({ error: { code: e.code, message: e.message, details: e.details } }, true));
          console.error('[writepad] mcp tool error:', e instanceof Error ? e.message : 'unknown');
          return ok(id, toolText({ error: { code: 'internal', message: 'Something went wrong' } }, true));
        }
      }
      default: return fail(id, CODES.methodNotFound, `Method not found: ${method.slice(0, 60)}`);
    }
  },
});

/** The optional server-to-client stream is not offered. */
export const GET = defineRoute({
  output: z.unknown(),
  handler: async () => { throw new AppError(405, 'method_not_allowed', 'This MCP endpoint answers POST only'); },
});
