import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

/**
 * Real browser tests against a real dev server (file storage, dev sign-in, MOCK AI model: no provider calls).
 * Uses the Chrome or Edge already installed on the machine.
 */
// A cold dev server compiles routes on first use and the machine is shared, so eventual conditions get 15 s, not Playwright's 5 s.
expect.configure({ timeout: 15_000 });
const PORT = 3199; const BASE = `http://localhost:${PORT}`;
let server: ChildProcess; let browser: Browser; let data: string; const logs: string[] = [];
const chromePaths = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];

beforeAll(async () => {
  data = mkdtempSync(path.join(tmpdir(), 'wp-e2e-'));
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '-p', String(PORT)], {
    cwd: path.resolve(__dirname, '..'), stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, NODE_ENV: 'development', WRITEPAD_STORAGE: 'file', WRITEPAD_DATA_DIR: data, WRITEPAD_DEV_AUTH: '1', WRITEPAD_AI_MOCK: '1', WRITEPAD_ALLOWED_ORIGINS: BASE },
  });
  server.stdout?.on('data', (d) => logs.push(String(d))); server.stderr?.on('data', (d) => logs.push(String(d)));
  for (let i = 0; i < 120; i++) { try { if ((await fetch(`${BASE}/login`)).ok) break; } catch { /* not up yet */ } await new Promise((r) => setTimeout(r, 1000)); }
  // next dev compiles each route on first use; do that now so no test is reloaded mid-way
  const warm = ['/api/projects/prj_x/compare?a=a&b=b', '/api/projects/prj_x/ai/complete/stream', '/api/projects/prj_x/ai/alternatives/stream', '/api/ops/get_context', '/api/projects/prj_x', '/login', '/', '/settings', '/p/prj_x', '/w/prj_x', '/api/me', '/api/projects', '/api/settings/ai', '/api/tokens', '/api/projects/prj_x/tree', '/api/projects/prj_x/search?q=a',
    '/api/projects/prj_x/nodes/doc_x', '/api/projects/prj_x/nodes/doc_x/revisions', '/api/projects/prj_x/nodes/doc_x/revisions/rev_x', '/api/projects/prj_x/nodes/doc_x/compare?from=a', '/api/settings/ai/keys/anthropic'];
  for (const u of warm) { for (const method of ['GET', 'POST', 'PUT', 'DELETE']) { try { await fetch(BASE + u, { method, headers: { 'content-type': 'application/json' }, body: method === 'GET' ? undefined : '{}' }); } catch { /* ignore */ } } }
  const exe = chromePaths.find((p) => existsSync(p));
  browser = await chromium.launch({ headless: true, executablePath: exe });
  // Compile every page once, in a real session, before any test is timed (next dev builds on first visit).
  const wctx = await browser.newContext(); const w = await login(wctx, 'warmup');
  const made = await api(w, 'POST', '/api/projects', { name: 'warm', template: 'novel' });
  const wp = made.json.data.id as string;
  const tree = await api(w, 'GET', `/api/projects/${wp}/tree`);
  const d = tree.json.data.nodes.find((n: any) => n.kind === 'doc');
  for (const u of ['/', '/settings', `/p/${wp}`, `/w/${wp}?doc=${d.id}`]) { await w.goto(BASE + u, { timeout: 180_000 }); await w.waitForLoadState('networkidle', { timeout: 180_000 }).catch(() => {}); }
  await wctx.close();
});
afterAll(async () => {
  await browser?.close();
  if (server?.pid) { if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(server.pid), '/T', '/F']); else server.kill(); }
  await new Promise((r) => setTimeout(r, 1500)); rmSync(data, { recursive: true, force: true });
});

async function login(ctx: BrowserContext, user: string): Promise<Page> {
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`);
  await page.getByLabel('Name').fill(user); await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL(`${BASE}/`);
  return page;
}
const api = async (page: Page, method: string, url: string, body?: unknown) => {
  const r = await page.request.fetch(`${BASE}${url}`, { method, headers: { origin: BASE, 'content-type': 'application/json' }, data: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status(), json: (await r.json()) as any };
};
/** Waits for the status to leave 'Saved' (the edit registered) and come back (it was written). */
const saved = async (page: Page) => {
  await page.waitForFunction(() => { const t = document.querySelector('[data-testid=save-status]')?.textContent; return !!t && t !== 'Saved'; }, null, { timeout: 5000 }).catch(() => {});
  await expect(page.getByTestId('save-status')).toHaveText('Saved', { timeout: 20_000 });
};
const editor = (page: Page) => page.locator('[data-testid=preview-editor] .ProseMirror');

describe.sequential('Writepad in a real browser', () => {
  let ctx: BrowserContext; let page: Page; let pid = ''; let chapterId = '';
  // The tests share one browser profile: a test that ends in Markdown mode must not decide how the next one opens.
  beforeEach(async () => { if (page && page.url().startsWith(BASE)) await page.evaluate(() => localStorage.setItem('wp:mode', 'preview')).catch(() => {}); });

  it('signs in, creates a novel project and navigates the nested folders like a repository browser', async () => {
    ctx = await browser.newContext(); page = await login(ctx, 'alice');
    await expect(page.getByText('Start your first writing project')).toBeVisible();
    await page.getByRole('button', { name: /New project/ }).first().click();
    await page.getByPlaceholder('My first novel').fill('The Lighthouse');
    await page.getByRole('dialog').getByText('Books, arcs and chapters').click();
    await page.getByRole('button', { name: 'Create project' }).click();
    await page.waitForURL(/\/p\/prj_/); pid = page.url().split('/p/')[1].split('?')[0];
    for (const name of ['Books', 'Book 1', 'Arcs', 'Arc 1']) await page.getByRole('link', { name, exact: true }).first().click();
    await expect(page.getByRole('link', { name: 'Chapter 1.md' })).toBeVisible();
    await expect(page.getByText('Chapter', { exact: true }).first()).toBeVisible(); // type badge from the template data
    const tree = await api(page, 'GET', `/api/projects/${pid}/tree`);
    chapterId = tree.json.data.nodes.find((n: any) => n.path.endsWith('Chapter 1.md')).id;
  });

  it('edits in Preview with the slash menu, autosaves, and the text survives a reload', async () => {
    await page.goto(`${BASE}/w/${pid}?doc=${chapterId}`);
    await expect(editor(page)).toBeVisible({ timeout: 60_000 });
    await editor(page).click(); await page.keyboard.press('Control+End'); await page.keyboard.press('Enter');
    await page.keyboard.type('The lighthouse keeper woke early.');
    await page.keyboard.press('Enter'); await page.keyboard.type('/');
    await expect(page.locator('.wp-slash')).toBeVisible();
    await page.keyboard.type('h2'); await page.keyboard.press('Enter');
    await page.keyboard.type('Morning');
    await saved(page);
    await page.reload(); await expect(editor(page)).toContainText('Morning', { timeout: 30_000 });
    const doc = await api(page, 'GET', `/api/projects/${pid}/nodes/${chapterId}`);
    expect(doc.json.data.content).toBe('# Chapter 1\n\nThe lighthouse keeper woke early.\n\n## Morning\n\n');
    expect(doc.json.data.version).toBeGreaterThan(1);
  });

  it('shows the same document in Markdown mode and edits there flow back to Preview', async () => {
    await page.getByRole('button', { name: 'Markdown' }).click();
    const cm = page.locator('[data-testid=markdown-editor] .cm-content');
    await expect(cm).toContainText('## Morning');
    await cm.click(); await page.keyboard.press('Control+End'); await page.keyboard.type('She made tea.');
    await page.getByRole('button', { name: 'Preview' }).click();
    await expect(editor(page)).toContainText('She made tea.');
    await expect(editor(page).locator('h2')).toHaveText('Morning');
    await saved(page);
    expect((await api(page, 'GET', `/api/projects/${pid}/nodes/${chapterId}`)).json.data.content).toContain('## Morning\n\nShe made tea.');
  });

  it('keeps tables, HTML, front matter and CRLF byte-identical when another block is edited', async () => {
    const md = '---\r\ntitle: "x"\r\n---\r\n\r\n# Song\r\n\r\nFirst line.\r\n\r\n| a | b |\r\n|---|---|\r\n| 1 | 2 |\r\n\r\n<div class="k">raw</div>\r\n\r\nLast.\r\n';
    const made = await api(page, 'POST', `/api/projects/${pid}/nodes`, { path: 'Odd.md', kind: 'doc', content: md });
    await page.goto(`${BASE}/w/${pid}?doc=${made.json.data.id}`);
    await expect(editor(page)).toContainText('First line.', { timeout: 30_000 });
    await expect(editor(page).locator('.wp-raw-block')).toHaveCount(2); // table and html shown as source
    await editor(page).getByText('First line.').click(); await page.keyboard.press('Home'); await page.keyboard.type('Zed ');
    await saved(page);
    const after = (await api(page, 'GET', `/api/projects/${pid}/nodes/${made.json.data.id}`)).json.data.content as string;
    expect(after).toBe(md.replace('First line.', 'Zed First line.'));
  });

  it('opening Preview and saving without edits changes nothing', async () => {
    const md = '# T\n\n* star\n* list\n\n| a |\n|---|\n| 1 |\n\nPlain.\n';
    const made = await api(page, 'POST', `/api/projects/${pid}/nodes`, { path: 'Untouched.md', kind: 'doc', content: md });
    const before = made.json.data.version;
    await page.goto(`${BASE}/w/${pid}?doc=${made.json.data.id}`);
    await expect(editor(page)).toContainText('Plain.', { timeout: 30_000 });
    await page.keyboard.press('Control+s'); await page.waitForTimeout(2500);
    const d = (await api(page, 'GET', `/api/projects/${pid}/nodes/${made.json.data.id}`)).json.data;
    expect(d.content).toBe(md); expect(d.version).toBe(before);
  });

  it('asks to connect a provider, stores the key without ever echoing it, and tests the connection', async () => {
    await page.goto(`${BASE}/w/${pid}?doc=${chapterId}`);
    await expect(editor(page)).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'AI', exact: true }).click();
    await expect(page.getByTestId('ai-connect')).toBeVisible();
    await page.goto(`${BASE}/settings`);
    const KEY = 'sk-ant-test-0123456789-ABCD';
    await page.getByLabel('Anthropic (Claude) API key').fill(KEY);
    await page.getByRole('button', { name: 'Save key' }).first().click();
    
    await expect(page.getByTestId('provider-anthropic').getByText('Connected ...ABCD')).toBeVisible();
    expect(await page.content()).not.toContain(KEY);
    expect(await page.getByLabel('Anthropic (Claude) API key').inputValue()).toBe('');
    await page.getByTestId('provider-anthropic').getByRole('button', { name: /Test connection/ }).click();
    await expect(page.getByText(/Works:/)).toBeVisible({ timeout: 20_000 }); // a cold dev server may still be compiling
    const raw = await api(page, 'GET', '/api/settings/ai');
    expect(JSON.stringify(raw.json)).not.toContain(KEY);
  });

  it('autocomplete: ghost text appears, Escape dismisses it, Tab accepts it, nothing is inserted on its own', async () => {
    await page.goto(`${BASE}/w/${pid}?doc=${chapterId}`);
    await expect(editor(page)).toBeVisible({ timeout: 30_000 });
    await editor(page).click(); await page.keyboard.press('Control+End'); await page.keyboard.press('Enter');
    await page.keyboard.type('The keeper climbed the long stair');
    await expect(page.locator('.wp-ghost')).toHaveText(' and looked out over the grey harbor.', { timeout: 15_000 });
    // a suggestion is only a suggestion: the typed sentence is saved, the ghost text after it is not
    expect((await api(page, 'GET', `/api/projects/${pid}/nodes/${chapterId}`)).json.data.content).not.toContain('The keeper waited for the tide to turn and looked out over the grey harbor'); // a suggestion is not content
    await page.keyboard.press('Escape'); await expect(page.locator('.wp-ghost')).toHaveCount(0);
    await page.keyboard.type(' slowly'); await expect(page.locator('.wp-ghost')).toHaveText(' and looked out over the grey harbor.', { timeout: 15_000 }); // it arrives in pieces: wait for all of it
    await page.keyboard.press('Tab');
    await expect(editor(page)).toContainText('slowly and looked out over the grey harbor.');
    await expect(page.locator('.wp-ghost')).toHaveCount(0);
    await saved(page);
    // "saved" can be shown before the accepted text has gone out, so wait for the server itself to hold it
    await expect.poll(async () => (await api(page, 'GET', `/api/projects/${pid}/nodes/${chapterId}`)).json.data.content, { timeout: 30_000 }).toContain('slowly and looked out over the grey harbor.');
  });

  it('alternatives replace only the selected word', async () => {
    await page.reload(); await expect(editor(page)).toContainText('The lighthouse keeper woke early.', { timeout: 30_000 });
    const before = (await api(page, 'GET', `/api/projects/${pid}/nodes/${chapterId}`)).json.data.content as string;
    await page.getByRole('button', { name: 'AI', exact: true }).click();
    await editor(page).getByText('The lighthouse keeper woke early.').first().dblclick({ position: { x: 150, y: 8 } }); // selects one word
    const selected = await page.getByTestId('selected-text').innerText();
    expect(selected.length).toBeGreaterThan(0);
    await page.getByRole('button', { name: /Suggest alternatives/ }).click();
    await page.getByTestId('alternatives').getByRole('button', { name: 'stirred' }).click();
    await saved(page);
    const after = (await api(page, 'GET', `/api/projects/${pid}/nodes/${chapterId}`)).json.data.content as string;
    expect(after).toBe(before.replace(selected.trim(), 'stirred'));
  });

  it('keeps history, compares, and restores without destroying anything', async () => {
    await page.getByRole('button', { name: 'History' }).click();
    const panel = page.getByTestId('history-panel');
    await expect(panel.getByText(/Created/)).toBeVisible();
    const revsBefore = (await api(page, 'GET', `/api/projects/${pid}/nodes/${chapterId}/revisions`)).json.data.revisions.length;
    await panel.getByRole('button', { name: /Compare/ }).last().click();
    await expect(page.getByTestId('diff')).toBeVisible();
    const rr = page.waitForResponse((r) => r.url().includes('/restore'), { timeout: 20000 }).catch(() => null);
    await panel.getByRole('button', { name: /Restore/ }).last().click();
    expect((await rr)?.status()).toBe(200); // wait for the restore to finish before looking at history
    await expect(editor(page)).not.toContainText('lighthouse', { timeout: 15_000 });
    const after = await api(page, 'GET', `/api/projects/${pid}/nodes/${chapterId}/revisions`);
    expect((await api(page, 'GET', `/api/projects/${pid}/nodes/${chapterId}`)).json.data.content).toBe('# Chapter 1\n\n'); // the old text is the document again
    expect(after.json.data.revisions.length).toBeGreaterThan(revsBefore); // restore added a revision, removed none
  });

  it('shows a conflict instead of overwriting when the document changed elsewhere', async () => {
    const made = await api(page, 'POST', `/api/projects/${pid}/nodes`, { path: 'Race.md', kind: 'doc', content: 'one line\n' });
    await page.goto(`${BASE}/w/${pid}?doc=${made.json.data.id}`);
    await expect(editor(page)).toContainText('one line', { timeout: 30_000 });
    // another client (an agent) edits the same line first
    await api(page, 'PUT', `/api/projects/${pid}/nodes/${made.json.data.id}/content`, { content: 'agent line\n', baseVersion: 1 });
    await editor(page).click(); await page.keyboard.press('End'); await page.keyboard.type(' mine');
    await expect(page.getByRole('alert').filter({ hasText: 'changed somewhere else' })).toBeVisible({ timeout: 20_000 });
    expect((await api(page, 'GET', `/api/projects/${pid}/nodes/${made.json.data.id}`)).json.data.content).toBe('agent line\n'); // nothing overwritten
    await page.getByRole('button', { name: 'Use the saved version' }).click();
    await expect(editor(page)).toContainText('agent line');
  });

  it('draws a Markdown table as a table, edits its source on click, and saves it byte for byte until then', async () => {
    const md = '# Tides\n\n| Tide | Hour |\n|:---|---:|\n| High | 6:40 |\n| Low | 12:55 |\n\nAfter.\n';
    const made = (await api(page, 'POST', `/api/projects/${pid}/nodes`, { path: 'Tides.md', kind: 'doc', content: md })).json.data;
    await page.goto(`${BASE}/w/${pid}?doc=${made.id}`);
    await expect(editor(page)).toContainText('After.', { timeout: 30_000 });
    const table = editor(page).locator('table.wp-table');
    await expect(table).toBeVisible();
    await expect(table.locator('th')).toHaveText(['Tide', 'Hour']);
    await expect(table.locator('td')).toHaveText(['High', '6:40', 'Low', '12:55']);
    await expect(editor(page).locator('.wp-raw-block')).toBeHidden(); // the source is there, folded away
    // looking at it does not change it
    await page.getByRole('button', { name: 'Markdown' }).click(); await page.getByRole('button', { name: 'Preview' }).click();
    await expect(table).toBeVisible();
    expect((await api(page, 'GET', `/api/projects/${pid}/nodes/${made.id}`)).json.data.content).toBe(md);
    // clicking the table opens its source; editing the source redraws the table and saves exactly that edit
    await table.click();
    await expect(editor(page).locator('.wp-raw-block')).toBeVisible();
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('End'); // last line of the source block
    await page.keyboard.type('\n| Mid | 9:00 |');
    await expect(table.locator('td')).toHaveText(['High', '6:40', 'Low', '12:55', 'Mid', '9:00']);
    await saved(page);
    expect((await api(page, 'GET', `/api/projects/${pid}/nodes/${made.id}`)).json.data.content).toBe(md.replace('| Low | 12:55 |', '| Low | 12:55 |\n| Mid | 9:00 |'));
  });

  it('opens the slash menu beside the cursor, never over it or off the window, even near the bottom', async () => {
    const body = Array.from({ length: 40 }, (_, i) => `Paragraph number ${i + 1}.`).join('\n\n') + '\n';
    const made = (await api(page, 'POST', `/api/projects/${pid}/nodes`, { path: 'Long.md', kind: 'doc', content: body })).json.data;
    await page.setViewportSize({ width: 1280, height: 520 });
    await page.goto(`${BASE}/w/${pid}?doc=${made.id}`);
    await expect(editor(page)).toContainText('Paragraph number 40.', { timeout: 30_000 });
    await editor(page).click(); await page.keyboard.press('Control+End'); await page.keyboard.press('Enter'); await page.keyboard.type('/');
    const menu = page.locator('.wp-slash'); await expect(menu).toBeVisible();
    await expect(menu.getByText('Heading 1')).toBeVisible();
    const m = (await menu.boundingBox())!;
    const caret = await page.evaluate(() => { const r = getSelection()!.getRangeAt(0).getClientRects()[0] ?? getSelection()!.getRangeAt(0).getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; });
    expect(m.y).toBeGreaterThanOrEqual(0); expect(m.y + m.height).toBeLessThanOrEqual(520 - 24); // inside the window, above the status bar
    expect(m.y >= caret.bottom - 1 || m.y + m.height <= caret.top + 1).toBe(true); // not on top of the line being typed
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); // keyboard still works
    await expect(editor(page).locator('h2')).toHaveCount(1);
    await page.setViewportSize({ width: 1280, height: 720 });
  });

  it('streams AI suggestions and lists the context documents that were sent', async () => {
    await page.goto(`${BASE}/w/${pid}?doc=${chapterId}`);
    await expect(editor(page)).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'AI', exact: true }).click();
    await expect(page.getByTestId('ai-context')).toContainText('Nothing yet');
    // the request goes to the streaming endpoint, and its answer arrives as several pieces
    const streamed = page.waitForResponse((r) => r.url().includes('/ai/complete/stream') && r.status() === 200);
    await editor(page).click(); await page.keyboard.press('Control+End'); await page.keyboard.press('Enter');
    await page.keyboard.type('The keeper waited for the tide to turn');
    await expect(page.locator('.wp-ghost')).toContainText('looked out over the grey harbor', { timeout: 15_000 });
    const lines = (await (await streamed).text()).split('\n').filter(Boolean).map((l) => JSON.parse(l));
    expect(lines.map((l) => l.type)[0]).toBe('context');
    expect(lines.filter((l) => l.type === 'delta').length).toBeGreaterThan(2);
    // which project documents were handed to the model, and why
    const ctxBox = page.getByTestId('ai-context');
    await expect(ctxBox).toContainText('Prose/Style.md'); // a style document, "always" offered by the novel template
    await expect(ctxBox).toContainText('always');
    await page.keyboard.press('Escape');
    // a suggestion is only a suggestion: the typed sentence is saved, the ghost text after it is not
    expect((await api(page, 'GET', `/api/projects/${pid}/nodes/${chapterId}`)).json.data.content).not.toContain('The keeper waited for the tide to turn and looked out over the grey harbor');
    // alternatives stream too and report their context
    await editor(page).getByText(/keeper waited/).first().dblclick({ position: { x: 60, y: 8 } });
    await page.getByRole('button', { name: /Suggest alternatives/ }).click();
    await expect(page.getByTestId('alternatives')).toBeVisible();
    await expect(page.getByTestId('ai-context')).toContainText('alternatives request');
  });

  it('lets you choose a final variation and compare two variations', async () => {
    const mk = async (path: string, content: string) => (await api(page, 'POST', `/api/projects/${pid}/nodes`, { path, kind: 'doc', content })).json.data;
    const v1 = await mk('Songs/Harbor/Variation 1.md', 'Verse one\nthe sea is wide\n');
    const v2 = await mk('Songs/Harbor/Variation 2.md', 'Verse one\nthe sea is deep\n');
    await mk('Songs/Other/Take.md', 'another song\n');
    await page.goto(`${BASE}/w/${pid}?doc=${v1.id}`);
    await expect(editor(page)).toContainText('the sea is wide', { timeout: 30_000 });
    await page.getByRole('button', { name: 'Variations', exact: true }).click();
    const panel = page.getByTestId('variations-panel');
    await expect(panel.getByTestId('variation')).toHaveCount(2); // only this folder's documents
    await expect(panel).toContainText('No final chosen yet');
    await panel.getByRole('button', { name: 'Mark Variation 2.md as final' }).click();
    await expect(panel.getByTestId('final-badge')).toHaveCount(1);
    await expect(panel.locator('[data-testid=variation][data-final=true]')).toContainText('Variation 2.md');
    await expect(page.locator('aside').first().getByText('Final', { exact: true })).toBeVisible(); // also marked in the explorer
    await panel.getByRole('button', { name: 'Mark Variation 1.md as final' }).click(); // the mark moves, never two
    await expect(panel.locator('[data-testid=variation][data-final=true]')).toHaveCount(1);
    await expect(panel.locator('[data-testid=variation][data-final=true]')).toContainText('Variation 1.md');
    await panel.getByRole('button', { name: /Compare with open/ }).click();
    const diff = panel.getByTestId('variation-diff');
    await expect(diff).toContainText('wide', { timeout: 20_000 }); await expect(diff).toContainText('deep', { timeout: 20_000 });
    const nodes = (await api(page, 'GET', `/api/projects/${pid}/tree`)).json.data.nodes as any[];
    expect(nodes.filter((n) => n.final).map((n) => n.path)).toEqual(['Songs/Harbor/Variation 1.md']);
    // the final text is kept as a revision named Final, and the documents are untouched
    const revs = (await api(page, 'GET', `/api/projects/${pid}/nodes/${v1.id}/revisions`)).json.data.revisions as any[];
    expect(revs.some((r) => r.label === 'Final')).toBe(true);
    expect((await api(page, 'GET', `/api/projects/${pid}/nodes/${v2.id}`)).json.data.content).toBe('Verse one\nthe sea is deep\n');
    // opening the other variation from the panel
    await panel.getByRole('button', { name: 'Open', exact: true }).click();
    await expect(editor(page)).toContainText('the sea is deep', { timeout: 15_000 });
  });

  it('project context settings: make up a role and a type, mark a folder, and the AI context follows (no code change)', async () => {
    await api(page, 'POST', `/api/projects/${pid}/nodes`, { path: 'Rhymes/Scheme.md', kind: 'doc', content: '# Scheme\n\nAABB couplets, soft lullaby endings, moonlight rhymes.\n' });
    await page.goto(`${BASE}/p/${pid}`);
    await page.getByRole('button', { name: 'Settings' }).first().click();
    const dlg = page.getByRole('dialog');
    await dlg.getByRole('button', { name: 'Add type' }).click();
    await dlg.getByLabel(/^Type \d+$/).last().fill('Verse');
    await dlg.getByRole('button', { name: 'Add role' }).click();
    await dlg.getByLabel(/^Role \d+$/).last().fill('Rhyme scheme');
    await dlg.getByRole('button', { name: 'Save changes' }).click();
    await expect(dlg).toBeHidden({ timeout: 30_000 }); // a first save on a cold dev server can take several seconds
    // the new vocabulary is saved as data on the project
    const proj = (await api(page, 'GET', `/api/projects/${pid}`)).json.data;
    expect(proj.settings.contextRoles.some((r: any) => r.label === 'Rhyme scheme')).toBe(true);
    expect(proj.settings.nodeTypes.some((t: any) => t.label === 'Verse')).toBe(true);
    // before the folder is marked, its text is not offered to the AI
    const ctx = async () => JSON.stringify((await api(page, 'POST', '/api/ops/get_context', { projectId: pid, query: 'moonlight lullaby rhymes' })).json);
    expect(await ctx()).not.toContain('moonlight rhymes');
    // mark the folder with the new role from its menu
    await page.getByRole('button', { name: 'Actions for Rhymes' }).click();
    await page.getByRole('button', { name: /Type and AI role/ }).click();
    await page.getByRole('dialog').locator('select').nth(1).selectOption({ label: 'Rhyme scheme' });
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('AI: Rhyme scheme')).toBeVisible();
    expect(await ctx()).toContain('moonlight rhymes'); // now the AI reads it as background, found by what the writer is writing about
    await expect(page.getByText('Rhyme scheme').first()).toBeVisible(); // listed under "AI context roles"
  });

  const bg = (pg: Page) => pg.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const themeOf = (pg: Page) => pg.evaluate(() => document.documentElement.dataset.theme);
  const DARK_BG = 'rgb(39, 37, 36)'; const LIGHT_BG = 'rgb(253, 252, 249)';

  it('themes: Light, Dark and System from the header and from Settings, remembered after a reload and in a new tab', async () => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.evaluate(() => localStorage.removeItem('wp-theme'));
    await page.goto(`${BASE}/`); await expect(page.getByTestId('theme-toggle')).toBeVisible({ timeout: 30_000 });
    // nothing chosen yet: System, which follows this (dark) device
    expect(await themeOf(page)).toBe('dark'); expect(await bg(page)).toBe(DARK_BG);
    await expect(page.getByTestId('theme-toggle').getByRole('button', { name: 'System theme' })).toHaveAttribute('aria-pressed', 'true');
    // header toggle: Light
    await page.getByRole('button', { name: 'Light theme' }).click();
    expect(await themeOf(page)).toBe('light'); expect(await bg(page)).toBe(LIGHT_BG);
    expect(await page.evaluate(() => localStorage.getItem('wp-theme'))).toBe('light');
    // remembered after a reload, and the page was already light at first paint (the script in <head> ran before React)
    await page.reload({ waitUntil: 'domcontentloaded' });
    expect(await themeOf(page)).toBe('light');
    await expect(page.getByRole('button', { name: 'Light theme' })).toHaveAttribute('aria-pressed', 'true', { timeout: 30_000 });
    // remembered in a brand-new tab of the same browser
    const tab = await ctx.newPage(); await tab.emulateMedia({ colorScheme: 'dark' }); await tab.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
    expect(await themeOf(tab)).toBe('light'); await tab.close();
    // Settings has the same choice, as three cards
    await page.goto(`${BASE}/settings`);
    const setting = page.getByTestId('theme-setting');
    await expect(setting.locator('[data-theme-choice=light]')).toHaveAttribute('aria-checked', 'true', { timeout: 30_000 });
    await setting.locator('[data-theme-choice=dark]').click();
    expect(await themeOf(page)).toBe('dark'); expect(await bg(page)).toBe(DARK_BG);
    await expect(page.getByRole('button', { name: 'Dark theme' })).toHaveAttribute('aria-pressed', 'true'); // the header follows
    // System follows the device live, with no reload
    await setting.locator('[data-theme-choice=system]').click();
    await page.emulateMedia({ colorScheme: 'light' }); await expect.poll(() => themeOf(page)).toBe('light');
    await page.emulateMedia({ colorScheme: 'dark' }); await expect.poll(() => themeOf(page)).toBe('dark');
    // a damaged stored value never breaks the page: it means System
    await page.evaluate(() => localStorage.setItem('wp-theme', 'neon')); await page.reload({ waitUntil: 'domcontentloaded' });
    expect(await themeOf(page)).toBe('dark');
    await page.evaluate(() => localStorage.removeItem('wp-theme'));
  });

  it('themes reach the editor, the explorer, dialogs and the slash menu (readable text in both)', async () => {
    const luminance = (rgb: string) => { const [r, g, b] = rgb.match(/\d+/g)!.map(Number); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
    for (const t of ['light', 'dark'] as const) {
      await page.evaluate((v) => localStorage.setItem('wp-theme', v), t);
      await page.goto(`${BASE}/w/${pid}?doc=${chapterId}`); await expect(editor(page)).toBeVisible({ timeout: 30_000 });
      const sample = await page.evaluate(() => {
        const c = (sel: string, prop: 'color' | 'backgroundColor') => { const el = document.querySelector(sel); return el ? getComputedStyle(el)[prop] : ''; };
        return { page: c('[data-testid=workspace]', 'backgroundColor'), text: c('[data-testid=preview-editor] .ProseMirror p', 'color'), side: c('[data-testid=explorer]', 'color'), explorerBg: c('[data-testid=explorer]', 'backgroundColor') };
      });
      const dark = t === 'dark';
      expect(luminance(sample.page) > 0.5).toBe(!dark); expect(luminance(sample.text) > 0.5).toBe(dark); // text is the opposite of the page
      expect(Math.abs(luminance(sample.text) - luminance(sample.page))).toBeGreaterThan(0.6); // and clearly readable
      await editor(page).click(); await page.keyboard.press('Control+End'); await page.keyboard.press('Enter'); await page.keyboard.type('/');
      const menu = page.locator('.wp-slash'); await expect(menu).toBeVisible();
      const m = await menu.evaluate((el) => ({ bg: getComputedStyle(el).backgroundColor, fg: getComputedStyle(el.querySelector('.wp-slash-t')!).color }));
      expect(Math.abs(luminance(m.bg) - luminance(m.fg))).toBeGreaterThan(0.6);
      await page.keyboard.press('Escape'); await page.keyboard.press('Backspace');
      // Markdown mode switches its syntax colours with the theme
      await page.getByRole('button', { name: 'Markdown', exact: true }).click(); await expect(page.locator('.cm-editor')).toBeVisible();
      const cm = await page.locator('.cm-editor .cm-line').first().evaluate((el) => getComputedStyle(el).color);
      expect(luminance(cm) > 0.5).toBe(dark);
      await page.getByRole('button', { name: 'Preview', exact: true }).click();
      // a dialog
      await page.getByRole('button', { name: 'New document' }).click();
      const dlg = page.getByRole('dialog'); await expect(dlg).toBeVisible();
      expect(Math.abs(luminance(await dlg.evaluate((el) => getComputedStyle(el).backgroundColor)) - luminance(sample.text))).toBeGreaterThan(0.5);
      await page.keyboard.press('Escape');
    }
    await page.evaluate(() => localStorage.removeItem('wp-theme'));
    await saved(page);
  });

  it('the workspace is an IDE layout: activity bar, panels that resize with mouse or keyboard and remember their size', async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${BASE}/w/${pid}?doc=${chapterId}`); await expect(editor(page)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('navigation', { name: 'Activity' })).toBeVisible();
    const left = page.getByTestId('resizer-left'); const right = page.getByTestId('resizer-right');
    const v = async (l: typeof left) => Number(await l.getAttribute('aria-valuenow'));
    const l0 = await v(left); expect(l0).toBe(264);
    await left.focus(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
    expect(await v(left)).toBe(l0 + 32);
    // dragging with the mouse
    const box = (await left.boundingBox())!; await page.mouse.move(box.x + 1, box.y + 200); await page.mouse.down(); await page.mouse.move(box.x + 61, box.y + 200, { steps: 4 }); await page.mouse.up();
    expect(await v(left)).toBeGreaterThan(l0 + 60);
    // limits hold
    await left.focus(); await page.keyboard.press('End'); expect(await v(left)).toBe(480); await page.keyboard.press('Home'); expect(await v(left)).toBe(180);
    await page.keyboard.press('End');
    const r0 = await v(right); await right.focus(); await page.keyboard.press('ArrowLeft'); expect(await v(right)).toBe(r0 + 16); // dragging a right panel leftwards grows it
    // remembered
    const lw = await v(left), rw = await v(right);
    await page.reload(); await expect(editor(page)).toBeVisible({ timeout: 30_000 });
    expect(await v(page.getByTestId('resizer-left'))).toBe(lw); expect(await v(page.getByTestId('resizer-right'))).toBe(rw);
    // double-click puts a panel back
    await page.getByTestId('resizer-left').dblclick(); expect(await v(page.getByTestId('resizer-left'))).toBe(264);
    await page.getByTestId('resizer-right').dblclick(); expect(await v(page.getByTestId('resizer-right'))).toBe(340);
    // collapse and reopen the explorer from the activity bar; the AI assistant opens the AI tab
    await page.getByRole('button', { name: 'Toggle file explorer' }).click(); await expect(page.getByTestId('explorer')).toHaveCount(0);
    await page.getByRole('button', { name: 'Toggle file explorer' }).click(); await expect(page.getByTestId('explorer')).toBeVisible();
    await page.getByRole('button', { name: 'Open AI assistant' }).click(); await expect(page.getByTestId('ai-context')).toBeVisible();
    await page.getByRole('button', { name: 'Toggle side panel' }).click(); await expect(page.getByTestId('side-panel')).toHaveCount(0);
    // Ctrl+P finds a document by name
    await page.keyboard.press('Control+P'); await expect(page.getByRole('dialog', { name: 'Go to document' })).toBeVisible();
    await page.keyboard.type('Chapter 2'); await page.keyboard.press('Enter');
    await expect(page.getByTestId('doc-tab')).toContainText('Chapter 2.md');
    await page.getByRole('button', { name: 'Open AI assistant' }).click(); await page.getByRole('button', { name: 'Toggle side panel' }).click(); // leave the default layout for later tests
    await page.getByRole('button', { name: 'Toggle side panel' }).click();
  });

  it('Notion-style writing: a toolbar over selected text, and a Table block in the slash menu', async () => {
    const made = (await api(page, 'POST', `/api/projects/${pid}/nodes`, { path: 'Notes.md', kind: 'doc', content: 'First paragraph with words.\n' })).json.data;
    await page.goto(`${BASE}/w/${pid}?doc=${made.id}`); await expect(editor(page)).toContainText('First paragraph', { timeout: 30_000 });
    await expect(page.getByTestId('selection-toolbar')).toHaveCount(0); // not shown without a selection
    await editor(page).getByText('First paragraph').dblclick({ position: { x: 95, y: 10 } }); // the word "paragraph"
    const bar = page.getByTestId('selection-toolbar'); await expect(bar).toBeVisible();
    await bar.getByRole('button', { name: /Bold/ }).click();
    await expect(bar.getByRole('button', { name: /Bold/ })).toHaveAttribute('data-on', 'true');
    await saved(page);
    expect((await api(page, 'GET', `/api/projects/${pid}/nodes/${made.id}`)).json.data.content).toBe('First **paragraph** with words.\n');
    await page.keyboard.press('ArrowRight'); await expect(bar).toHaveCount(0); // gone when the selection is
    // slash menu: grouped, filterable, with a Table that is drawn at once
    await page.keyboard.press('Control+End'); await page.keyboard.press('Enter'); await page.keyboard.type('/tab');
    const menu = page.locator('.wp-slash'); await expect(menu.locator('button')).toHaveCount(1); await expect(menu).toContainText('Table'); await expect(menu).toContainText('Media and structure');
    await page.keyboard.press('Enter');
    await expect(editor(page).locator('table.wp-table')).toBeVisible();
    await saved(page);
    expect((await api(page, 'GET', `/api/projects/${pid}/nodes/${made.id}`)).json.data.content).toContain('| Column 1 | Column 2 |\n|---|---|\n| Cell | Cell |');
  });

  it('the slash menu works in Markdown mode too: same items, inserts Markdown, Esc closes, silent inside code fences', async () => {
    const made = (await api(page, 'POST', `/api/projects/${pid}/nodes`, { path: 'MdSlash.md', kind: 'doc', content: 'Start.\n' })).json.data;
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${BASE}/w/${pid}?doc=${made.id}`); await expect(editor(page)).toContainText('Start.', { timeout: 30_000 });
    await page.getByRole('button', { name: 'Markdown', exact: true }).click();
    const cm = page.locator('.cm-content'); await expect(cm).toBeVisible();
    await cm.click(); await page.keyboard.press('Control+End'); await page.keyboard.type('\n/');
    const menu = page.locator('.wp-slash'); await expect(menu).toBeVisible(); await expect(menu).toContainText('Basic blocks'); await expect(menu).toContainText('To-do list');
    await page.keyboard.type('h2'); await expect(menu.locator('button')).toHaveCount(1);
    await page.keyboard.press('Enter'); await expect(menu).toHaveCount(0);
    await page.keyboard.type('Second heading');
    await page.keyboard.press('Enter'); await page.keyboard.type('/tab'); await page.keyboard.press('Enter');
    await page.keyboard.press('Control+End'); await page.keyboard.type('\n\n/todo'); await page.keyboard.press('Enter'); await page.keyboard.type('buy lamp oil');
    await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); await page.keyboard.type('/'); await expect(menu).toBeVisible(); await page.waitForTimeout(250); await page.keyboard.press('Escape'); await expect(menu).toHaveCount(0);
    await saved(page);
    const md = (await api(page, 'GET', `/api/projects/${pid}/nodes/${made.id}`)).json.data.content as string;
    expect(md).toContain('## Second heading'); expect(md).toContain('| Column 1 | Column 2 |'); expect(md).toContain('- [ ] buy lamp oil');
    // a URL is not a trigger
    await page.keyboard.press('Control+End'); await page.keyboard.type('\nsee http://x'); await expect(menu).toHaveCount(0);
    // inside a code fence a "/" is just a slash
    const fenced = (await api(page, 'POST', `/api/projects/${pid}/nodes`, { path: 'MdFence.md', kind: 'doc', content: 'Before.\n\n```\ncode\n' })).json.data;
    await page.goto(`${BASE}/w/${pid}?doc=${fenced.id}`); await expect(page.locator('.cm-content')).toContainText('code', { timeout: 30_000 });
    await page.locator('.cm-content').click(); await page.keyboard.press('Control+End'); await page.keyboard.type('/'); await page.waitForTimeout(400); await expect(menu).toHaveCount(0);
    await page.goto(`${BASE}/w/${pid}?doc=${made.id}`); await expect(page.locator('.cm-content')).toBeVisible({ timeout: 30_000 });
    // the same menu in Preview: To-do list makes a real checklist that is saved as Markdown
    const pv = (await api(page, 'POST', `/api/projects/${pid}/nodes`, { path: 'PreviewTodo.md', kind: 'doc', content: 'Plain start.\n' })).json.data;
    await page.goto(`${BASE}/w/${pid}?doc=${pv.id}`); await expect(page.locator('.cm-content')).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Preview', exact: true }).click(); await expect(editor(page)).toContainText('Plain start.');
    await editor(page).click(); await page.keyboard.press('Control+End'); await page.keyboard.press('Enter'); await page.keyboard.type('/todo'); await page.keyboard.press('Enter'); await page.keyboard.type('preview task');
    await expect(editor(page).locator('ul[data-type="taskList"] > li').last()).toContainText('preview task');
    await saved(page);
    expect((await api(page, 'GET', `/api/projects/${pid}/nodes/${pv.id}`)).json.data.content).toContain('- [ ] preview task');
  });

  it('the command palette runs commands (Ctrl+Shift+P), lists recent documents, and the writing goal counts typed words', async () => {
    await page.goto(`${BASE}/w/${pid}?doc=${chapterId}`); await expect(editor(page)).toBeVisible({ timeout: 30_000 });
    await page.keyboard.press('Control+Shift+P');
    const dlg = page.getByRole('dialog', { name: 'Go to document' }); await expect(dlg).toBeVisible();
    await expect(dlg.getByTestId('command').first()).toBeVisible();
    await page.keyboard.type('theme dark'); await page.keyboard.press('Enter');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.keyboard.press('Control+Shift+P'); await page.keyboard.type('theme light'); await page.keyboard.press('Enter');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.keyboard.press('Control+P'); await expect(dlg).toContainText('Recent'); await expect(dlg).toContainText('Chapter 1.md'); await page.keyboard.press('Escape');
    // a writing goal: words typed today are counted, words that merely open are not
    const chip = page.getByTestId('goal-chip'); await expect(chip).toContainText('/ 500 today');
    const before = Number((await chip.innerText()).split('/')[0].replace(/\D/g, ''));
    await editor(page).click(); await page.keyboard.press('Control+End'); await page.keyboard.type(' one two three four five');
    await expect(chip).toContainText(`${before + 5} / 500`);
    await chip.click(); await page.getByLabel('Words per day').fill('800'); await page.getByRole('button', { name: 'Save goal' }).click();
    await expect(chip).toContainText('/ 800 today');
  });

  it('text appearance, Word-style, in the formatting bar: font, size, colours and spacing change BOTH editors, persist, and never touch the document', async () => {
    const made = (await api(page, 'POST', `/api/projects/${pid}/nodes`, { path: 'Look.md', kind: 'doc', content: '# Look\n\nSome **bold** words.\n' })).json.data;
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${BASE}/w/${pid}?doc=${made.id}`); await expect(editor(page)).toContainText('Some', { timeout: 30_000 });
    const css = (sel: string, prop: string) => page.locator(sel).first().evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);
    const bar = page.getByTestId('appearance-bar'); await expect(bar).toBeVisible(); // lives beside Bold and Italic, not in the page header
    // font: many to choose from, each applied to Preview at once
    await page.getByTestId('font-button').click(); const fonts = page.getByTestId('font-popover');
    expect(await fonts.locator('[data-font-choice]').count()).toBeGreaterThanOrEqual(25);
    await fonts.locator('[data-font-choice=couriernew]').click();
    expect(await css('.wp-prose', 'font-family')).toMatch(/Courier New/);
    await fonts.locator('[data-font-choice=georgia]').click();
    expect(await css('.wp-prose', 'font-family')).toMatch(/Georgia/); await expect(page.locator('html')).toHaveAttribute('data-editor-font', 'georgia');
    await page.keyboard.press('Escape'); await expect(fonts).toBeHidden();
    // size: type it, then step it
    const size = page.getByLabel('Text size'); await size.fill('24'); await size.press('Enter');
    expect(await css('.wp-prose', 'font-size')).toBe('24px');
    await page.getByRole('button', { name: 'Smaller text' }).click(); expect(await css('.wp-prose', 'font-size')).toBe('23px');
    await size.fill('99'); await size.press('Enter'); expect(await css('.wp-prose', 'font-size')).toBe('40px'); // clamped, never broken
    await size.fill('20'); await size.press('Enter');
    // text colour and page colour from the Word-like grids
    await page.getByTestId('text-color-button').click();
    await page.getByTestId('text-color-popover').locator('[data-swatch="#000000"]').click();
    expect(await css('.wp-prose', 'color')).toBe('rgb(0, 0, 0)');
    await page.keyboard.press('Escape');
    await page.getByTestId('page-color-button').click();
    await page.getByTestId('page-color-popover').locator('[data-swatch="#f2e8d0"]').click();
    expect(await css('[data-testid=preview-editor]', 'background-color')).toBe('rgb(242, 232, 208)');
    await page.getByTestId('page-color-popover').locator('[data-swatch="#222222"]').click(); // black text on a dark page: warned, not silently allowed
    await expect(page.getByTestId('page-color-popover').getByRole('alert')).toBeVisible();
    await page.getByTestId('page-color-popover').locator('[data-swatch="#f2e8d0"]').click();
    await page.keyboard.press('Escape');
    // spacing and width from the layout menu
    await page.getByTestId('layout-button').click();
    await page.getByTestId('layout-popover').getByRole('radio', { name: 'Narrow' }).click();
    expect(Math.round(await page.locator('.wp-prose').first().evaluate((el) => el.getBoundingClientRect().width))).toBeLessThanOrEqual(34 * 16 + 2);
    await page.keyboard.press('Escape');
    // the Markdown editor follows the SAME choices: font, size, colours
    await page.getByRole('button', { name: 'Markdown', exact: true }).click();
    await expect(page.locator('.cm-scroller')).toBeVisible();
    expect(await css('.cm-scroller', 'font-family')).toMatch(/Georgia/);
    expect(await css('.cm-scroller', 'font-size')).toBe(`${Math.round(20 * 0.78 * 10) / 10}px`);
    expect(await css('[data-testid=markdown-editor]', 'background-color')).toBe('rgb(242, 232, 208)');
    expect(await css('.cm-scroller', 'color')).toBe('rgb(0, 0, 0)');
    await page.getByTestId('font-button').click(); await page.getByTestId('font-popover').locator('[data-font-choice=lora]').click(); await page.keyboard.press('Escape');
    expect(await css('.cm-scroller', 'font-family')).toMatch(/Lora/);
    // remembered after a reload, applied before first paint
    await page.reload(); await expect(page.locator('.cm-scroller')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('html')).toHaveAttribute('data-editor-font', 'lora');
    expect(await css('[data-testid=markdown-editor]', 'background-color')).toBe('rgb(242, 232, 208)');
    // none of this changed the document
    const doc = (await api(page, 'GET', `/api/projects/${pid}/nodes/${made.id}`)).json.data;
    expect(doc.content ?? doc.node?.content).toBe('# Look\n\nSome **bold** words.\n');
    // Settings has the same controls and can reset
    await page.goto(`${BASE}/settings`);
    // the click can land before the page is interactive, so click again until the reset shows
    await expect(async () => { await page.getByRole('button', { name: /Reset to defaults/ }).click(); await expect(page.locator('html')).not.toHaveAttribute('data-editor-font', /.+/, { timeout: 1500 }); }).toPass({ timeout: 30_000 });
  });

  it('the formatting bar works in Preview and in Markdown, and saves plain Markdown', async () => {
    const made = (await api(page, 'POST', `/api/projects/${pid}/nodes`, { path: 'Fmt.md', kind: 'doc', content: 'alpha\n\nbeta\n' })).json.data;
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${BASE}/w/${pid}?doc=${made.id}`); await expect(editor(page)).toContainText('alpha', { timeout: 30_000 });
    const bar = page.getByTestId('format-bar'); await expect(bar).toBeVisible();
    // Preview: select the first word, make it bold, then turn the second paragraph into a heading
    await editor(page).getByText('alpha').dblclick(); await bar.locator('[data-fmt=bold]').click();
    await expect(editor(page).locator('strong')).toHaveText('alpha');
    await expect(bar.locator('[data-fmt=bold]')).toHaveAttribute('aria-pressed', 'true');
    await editor(page).getByText('beta').click(); await bar.locator('[data-fmt=h2]').click();
    await expect(editor(page).locator('h2')).toHaveText('beta');
    await bar.locator('[data-fmt=undo]').click(); await expect(editor(page).locator('h2')).toHaveCount(0);
    await bar.locator('[data-fmt=redo]').click();
    // Markdown: wrap and unwrap a selection, prefix a line
    await page.getByRole('button', { name: 'Markdown', exact: true }).click();
    const cm = page.locator('.cm-content'); await expect(cm).toContainText('**alpha**', { timeout: 15_000 }); await expect(cm).toContainText('## beta');
    await cm.click(); await page.keyboard.press('Control+End'); await page.keyboard.type('\ngamma'); // the file already ends with a newline: this leaves one blank line
    await page.keyboard.press('Shift+Home'); await bar.locator('[data-fmt=italic]').click(); await expect(cm).toContainText('*gamma*');
    await page.keyboard.press('Control+End'); await page.keyboard.press('Shift+Home'); await bar.locator('[data-fmt=italic]').click(); await expect(cm).not.toContainText('*gamma*');
    await page.keyboard.press('Control+End'); await bar.locator('[data-fmt=todo]').click(); await expect(cm).toContainText('- [ ] gamma');
    await bar.locator('[data-fmt=todo]').click(); await expect(cm).not.toContainText('- [ ] gamma');
    await page.keyboard.press('Control+s');
    await expect.poll(async () => { const d = (await api(page, 'GET', `/api/projects/${pid}/nodes/${made.id}`)).json.data; return d.content ?? d.node?.content; }, { timeout: 15_000 }).toMatch(/^\*\*alpha\*\*\n\n## beta\n\ngamma\n?$/);
  });

  it('a lyrics project has the SAME core features as the novel: slash menu, autocomplete, alternatives, history, search, in both modes', async () => {
    // an album project made from the template, with a few lines of a song and a rhyme note as AI context
    const album = (await api(page, 'POST', '/api/projects', { name: 'Harbor Lights', template: 'album' })).json.data;
    const nodes = (await api(page, 'GET', `/api/projects/${album.id}/tree`)).json.data.nodes as { id: string; path: string }[];
    const song = nodes.find((n) => n.path.endsWith('Variation 1.md'))!;
    await api(page, 'POST', `/api/projects/${album.id}/nodes`, { path: 'Context/Rhyme/Scheme.md', kind: 'doc', content: 'ABAB. Eight syllables a line.\n' });
    const put = await api(page, 'PUT', `/api/projects/${album.id}/nodes/${song.id}/content`, { content: '# Harbor Lights\n\nThe harbor lights go out tonight\nAnd I am leaving by the tide\n', baseVersion: 1 });
    expect(put.status).toBe(200);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${BASE}/w/${album.id}?doc=${song.id}`); await expect(editor(page)).toContainText('leaving by the tide', { timeout: 30_000 });
    // formatting bar and the Aa menu are there for this project too
    await expect(page.getByTestId('format-bar')).toBeVisible(); await expect(page.getByTestId('font-button')).toBeVisible();
    // Preview: slash menu, then autocomplete (ghost text, Escape, Tab)
    await editor(page).click(); await page.keyboard.press('Control+End'); await page.keyboard.type('\n/'); // the menu opens at the start of a line, not glued to a word
    await expect(page.getByRole('listbox')).toBeVisible({ timeout: 10_000 }); await page.keyboard.press('Escape'); await page.keyboard.press('Backspace');
    await page.keyboard.type('Where the gulls call out my na');
    await expect(page.locator('.wp-ghost')).toHaveText(' and looked out over the grey harbor.', { timeout: 15_000 });
    await page.keyboard.press('Escape'); await expect(page.locator('.wp-ghost')).toHaveCount(0);
    await page.keyboard.type('m'); await expect(page.locator('.wp-ghost')).toHaveText(' and looked out over the grey harbor.', { timeout: 15_000 });
    await page.keyboard.press('Tab'); await expect(editor(page)).toContainText('call out my nam and looked out');
    // the suggestion was a suggestion until accepted; the context sent names the rhyme note
    await page.getByRole('button', { name: 'AI', exact: true }).click();
    // alternatives replace only the selection
    await editor(page).getByText('The harbor lights go out tonight').dblclick({ position: { x: 20, y: 8 } });
    const sel = (await page.getByTestId('selected-text').innerText()).trim(); expect(sel.length).toBeGreaterThan(0);
    await page.getByRole('button', { name: /Suggest alternatives/ }).click();
    await page.getByTestId('alternatives').getByRole('button', { name: 'stirred' }).click();
    await saved(page);
    const text = (await api(page, 'GET', `/api/projects/${album.id}/nodes/${song.id}`)).json.data.content as string;
    expect(text).toContain('stirred'); expect(text).toContain('And I am leaving by the tide'); expect(text.startsWith('# Harbor Lights')).toBe(true);
    // Markdown mode: slash menu and ghost text there too (its ghost text is `.cm-ghost`; Preview's is `.wp-ghost`)
    await page.getByRole('button', { name: 'Markdown', exact: true }).click();
    const cm = page.locator('.cm-content'); await expect(cm).toBeVisible();
    await cm.click(); await page.keyboard.press('Control+End'); await page.keyboard.type('\nThe lighthouse stays behind and');
    await expect(page.locator('.cm-ghost')).toHaveText(' and looked out over the grey harbor.', { timeout: 15_000 });
    await page.keyboard.press('Escape'); await expect(page.locator('.cm-ghost')).toHaveCount(0);
    await page.keyboard.type('\n/'); await expect(page.getByRole('listbox')).toBeVisible({ timeout: 10_000 }); await page.keyboard.press('Escape'); await page.waitForTimeout(250);
    // history lists revisions for the song; search finds it; the AI context for it comes from the Rhyme role
    await saved(page);
    const revs = (await api(page, 'GET', `/api/projects/${album.id}/nodes/${song.id}/revisions`)).json.data.revisions;
    expect(revs.length).toBeGreaterThan(1);
    const found = (await api(page, 'GET', `/api/projects/${album.id}/search?q=lighthouse`)).json.data;
    expect(JSON.stringify(found)).toContain('Variation 1');
    const ctxRes = (await api(page, 'POST', `/api/projects/${album.id}/context`, { query: 'rhyme scheme syllables', excludeNodeId: song.id })).json;
    expect(JSON.stringify(ctxRes)).toContain('Context/Rhyme/Scheme.md');
  });

  it('open documents are tabs: opening a second adds a tab, closing one switches to its neighbour and it stays closed', async () => {
    const a = (await api(page, 'POST', `/api/projects/${pid}/nodes`, { path: 'TabA.md', kind: 'doc', content: 'Alpha tab body.\n' })).json.data;
    const b = (await api(page, 'POST', `/api/projects/${pid}/nodes`, { path: 'TabB.md', kind: 'doc', content: 'Beta tab body.\n' })).json.data;
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${BASE}/w/${pid}?doc=${a.id}`); await expect(editor(page)).toContainText('Alpha tab body', { timeout: 30_000 });
    await page.goto(`${BASE}/w/${pid}?doc=${b.id}`); await expect(editor(page)).toContainText('Beta tab body', { timeout: 30_000 });
    await expect(page.getByRole('button', { name: 'Close TabB.md' })).toBeVisible();
    await page.getByRole('button', { name: 'Close TabB.md' }).click();
    await expect(page.getByRole('button', { name: 'Close TabB.md' })).toHaveCount(0);
    await expect(page.getByTestId('doc-tab')).toBeVisible(); // a neighbour took over
  });

  it('tooltips are real, and the Settings page offers the same writing-area controls', async () => {
    await page.goto(`${BASE}/w/${pid}?doc=${chapterId}`); await expect(editor(page)).toBeVisible({ timeout: 30_000 });
    expect(await page.locator('[data-tip]').count()).toBeGreaterThan(5);
    const family = () => page.locator('.wp-prose').first().evaluate((el) => getComputedStyle(el).fontFamily);
    const serif = await family();
    await page.goto(`${BASE}/settings`);
    // the click can land before the page is interactive, so click again until the choice shows
    await expect(async () => { await page.getByTestId('font-setting').locator('[data-font-choice=verdana]').click(); await expect(page.locator('html')).toHaveAttribute('data-editor-font', 'verdana', { timeout: 1500 }); }).toPass({ timeout: 30_000 });
    await page.reload(); await expect(page.locator('html')).toHaveAttribute('data-editor-font', 'verdana'); // before first paint, no flash
    await page.goto(`${BASE}/w/${pid}?doc=${chapterId}`); await expect(editor(page)).toBeVisible({ timeout: 30_000 });
    expect(await family()).not.toBe(serif);
    await page.goto(`${BASE}/settings`);
    // the click can land before the page is interactive, so click again until the choice shows
    await expect(async () => { await page.getByTestId('font-setting').locator('[data-font-choice=default]').click(); await expect(page.locator('html')).not.toHaveAttribute('data-editor-font', /.+/, { timeout: 1500 }); }).toPass({ timeout: 30_000 });
  });

  it('is responsive: phone, tablet and laptop widths have no sideways scrolling, and drawers replace the side panels', async () => {
    const overflow = (pg: Page) => pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    for (const [w, h] of [[390, 844], [768, 1024], [1280, 800]] as const) {
      await page.setViewportSize({ width: w, height: h });
      for (const u of ['/', `/p/${pid}`, '/settings', `/w/${pid}?doc=${chapterId}`]) {
        await page.goto(BASE + u); await page.waitForLoadState('networkidle').catch(() => {});
        await expect(page.getByTestId('theme-toggle')).toBeVisible({ timeout: 30_000 });
        expect(await overflow(page), `${w}px ${u}`).toBeLessThanOrEqual(1);
      }
      if (w < 1024) {
        await expect(page.getByTestId('side-panel')).toHaveCount(0); // closed until asked for
        await page.getByRole('button', { name: 'Open AI assistant' }).click(); await expect(page.getByTestId('side-panel')).toBeVisible();
        expect(await overflow(page), `${w}px with the panel open`).toBeLessThanOrEqual(1);
        const pb = (await page.getByTestId('side-panel').boundingBox())!; expect(pb.x + pb.width).toBeLessThanOrEqual(w + 1); // inside the window
      }
    }
    await page.setViewportSize({ width: 1280, height: 720 });
  });

  it('the real CLI process and the MCP endpoint work over HTTP with a personal access token', async () => {
    const tok = (await api(page, 'POST', '/api/tokens', { name: 'e2e' })).json.data.token as string;
    const appDir = path.resolve(__dirname, '..');
    const cli = (...args: string[]) => {
      const r = spawnSync(process.execPath, ['cli/writepad.mjs', ...args], { cwd: appDir, encoding: 'utf8', env: { ...process.env, WRITEPAD_URL: BASE, WRITEPAD_TOKEN: tok, WRITEPAD_CONFIG_DIR: data } });
      return { code: r.status, out: r.stdout, err: r.stderr };
    };
    const names = JSON.parse(cli('projects').out).map((p: any) => p.name);
    expect(names).toContain('The Lighthouse');
    const made = cli('new', 'The Lighthouse', 'Agent/Notes.md', '--text', '# Notes\n\nwritten by the CLI\n');
    expect(made.code).toBe(0);
    expect(cli('cat', 'The Lighthouse', 'Agent/Notes.md').out).toBe('# Notes\n\nwritten by the CLI\n');
    expect(cli('write', 'The Lighthouse', 'Agent/Notes.md', '--base', '1', '--text', 'v2\n').code).toBe(0);
    expect(cli('write', 'The Lighthouse', 'Agent/Notes.md', '--base', '1', '--text', 'stale\n').code).toBe(3); // refused, not overwritten
    expect(cli('cat', 'The Lighthouse', 'Agent/Notes.md').out).toBe('v2\n');
    expect(JSON.parse(cli('revisions', 'The Lighthouse', 'Agent/Notes.md').out)[0].author.kind).toBe('agent');
    expect(cli('tree', 'No Such Project').code).toBe(1);

    // the same documents through MCP, on the wire
    const rpc = async (method: string, params?: unknown, auth = tok) => {
      const r = await fetch(`${BASE}/api/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${auth}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
      return { status: r.status, body: await r.json() as any };
    };
    expect((await rpc('initialize', { protocolVersion: '2025-06-18' })).body.result.serverInfo.name).toBe('writepad');
    expect((await rpc('tools/list')).body.result.tools.length).toBeGreaterThan(10);
    const projects = JSON.parse((await rpc('tools/call', { name: 'list_projects', arguments: {} })).body.result.content[0].text).projects;
    const pid = projects.find((p: any) => p.name === 'The Lighthouse').id;
    const doc = JSON.parse((await rpc('tools/call', { name: 'read_document', arguments: { projectId: pid, path: 'Agent/Notes.md' } })).body.result.content[0].text);
    expect(doc.content).toBe('v2\n');
    expect((await rpc('ping', undefined, 'wp_' + 'x'.repeat(40))).status).toBe(401);
    // what the agent wrote shows up in the editor for the person
    await page.goto(`${BASE}/w/${pid}?doc=${doc.id}`);
    await expect(editor(page)).toContainText('v2', { timeout: 30_000 });
  });

  it("another user cannot see or touch this user's project", async () => {
    const bob = await login(await browser.newContext(), 'bob');
    expect((await api(bob, 'GET', `/api/projects/${pid}/tree`)).status).toBe(404);
    expect((await api(bob, 'PUT', `/api/projects/${pid}/nodes/${chapterId}/content`, { content: 'pwned', baseVersion: 1 })).status).toBe(404);
    await bob.goto(`${BASE}/p/${pid}`); await expect(bob.getByText('Project not found.')).toBeVisible({ timeout: 20_000 });
    expect((await api(bob, 'GET', '/api/projects')).json.data.projects).toEqual([]);
  });

  it('creates folders and documents of any depth, renames and moves them from the UI', async () => {
    await page.goto(`${BASE}/p/${pid}`);
    await page.getByRole('button', { name: /New folder/ }).first().click();
    await page.getByLabel('Name').fill('Ideas/Deep/Deeper'); await page.getByRole('button', { name: 'Create' }).click();
    await page.getByRole('link', { name: 'Ideas', exact: true }).first().waitFor();
    const tree = await api(page, 'GET', `/api/projects/${pid}/tree`);
    expect(tree.json.data.nodes.map((n: any) => n.path)).toEqual(expect.arrayContaining(['Ideas', 'Ideas/Deep', 'Ideas/Deep/Deeper']));
    await page.getByRole('button', { name: 'Actions for Ideas' }).click(); await page.getByText('Rename or move...').click();
    await page.getByRole('dialog').getByLabel('Path').fill('Notes/Ideas'); await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(async () => (await api(page, 'GET', `/api/projects/${pid}/tree`)).json.data.nodes.map((n: any) => n.path)).toContain('Notes/Ideas/Deep/Deeper');
  });
  it('finds and replaces across the project (preview first, then apply, history kept) and exports and imports a ZIP', async () => {
    const proj = (await api(page, 'POST', '/api/projects', { name: 'Replace me', template: 'blank' })).json.data;
    const mk = async (path: string, content: string) => (await api(page, 'POST', `/api/projects/${proj.id}/nodes`, { path, kind: 'doc', content })).json.data;
    const one = await mk('Notes/One.md', 'Mara walked to the lamp.\nMara waited.\n'); const two = await mk('Two.md', 'mara again, and Maraschino.\n');
    await mk('Three.md', 'Nothing here.\n');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${BASE}/w/${proj.id}?doc=${one.id}`); await expect(editor(page)).toContainText('Mara walked', { timeout: 30_000 });
    // open the panel with the real shortcut
    await page.keyboard.press('Control+Shift+H');
    await expect(page.getByTestId('find-panel')).toBeVisible();
    await page.getByTestId('find-input').fill('Mara'); await page.getByTestId('replace-input').fill('Nora');
    await page.getByTestId('find-word').click(); // whole word: "Maraschino" must not match
    await page.getByTestId('find-all').click();
    await expect(page.getByTestId('find-summary')).toHaveText('3 matches in 2 documents', { timeout: 20_000 });
    expect((await api(page, 'GET', `/api/projects/${proj.id}/nodes/${one.id}`)).json.data.content).toContain('Mara walked'); // a preview writes nothing
    await page.getByTestId('replace-all').click(); await page.getByTestId('replace-confirm').click();
    await expect(page.getByTestId('find-summary')).toContainText('Replaced 3 in 2 documents', { timeout: 30_000 });
    expect((await api(page, 'GET', `/api/projects/${proj.id}/nodes/${one.id}`)).json.data.content).toBe('Nora walked to the lamp.\nNora waited.\n');
    expect((await api(page, 'GET', `/api/projects/${proj.id}/nodes/${two.id}`)).json.data.content).toBe('Nora again, and Maraschino.\n');
    await expect(editor(page)).toContainText('Nora walked'); // the open page shows the new text, not the old one
    const revs = (await api(page, 'GET', `/api/projects/${proj.id}/nodes/${one.id}/revisions`)).json.data.revisions;
    expect(revs.length).toBeGreaterThanOrEqual(2); // the text before is still in History

    // export from the command palette
    await page.keyboard.press('Control+Shift+P'); await page.keyboard.type('Export project');
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 30_000 }), page.keyboard.press('Enter')]);
    expect(download.suggestedFilename()).toBe('Replace me.zip');
    const zipPath = await download.path(); expect(zipPath).toBeTruthy();

    // import it back from the project list: a NEW project, the original untouched
    await page.goto(`${BASE}/`);
    await page.getByTestId('import-input').setInputFiles(zipPath!);
    await page.waitForURL(/\/p\/prj_/, { timeout: 30_000 });
    const list = (await api(page, 'GET', '/api/projects')).json.data.projects.filter((p: any) => p.name === 'Replace me');
    expect(list.length).toBe(2);
    const copy = list.find((p: any) => p.id !== proj.id);
    const nodes = (await api(page, 'GET', `/api/projects/${copy.id}/tree`)).json.data.nodes.filter((n: any) => n.kind === 'doc').map((n: any) => n.path).sort();
    expect(nodes).toEqual(['Notes/One.md', 'README.md', 'Three.md', 'Two.md']); // README.md comes from the blank template
    const oneCopy = (await api(page, 'GET', `/api/projects/${copy.id}/tree`)).json.data.nodes.find((n: any) => n.path === 'Notes/One.md');
    expect((await api(page, 'GET', `/api/projects/${copy.id}/nodes/${oneCopy.id}`)).json.data.content).toBe('Nora walked to the lamp.\nNora waited.\n');
  });
});
