'use client';
import { Check, KeyRound, Trash2, Zap } from 'lucide-react';
import { THEMES, useTheme } from '@/lib/client/theme';
import { useEditorPrefs } from '@/lib/client/use-editor-prefs';
import { TypographyControls } from '@/components/TypographyControls';
import { useCallback, useEffect, useState } from 'react';
import { Header } from '@/components/Header';
import { Badge, Button, ErrorText, Input } from '@/components/ui';
import { api, ApiError, timeAgo } from '@/lib/client/api';
import { loginUrl } from '@/lib/client/base';

type Provider = 'anthropic' | 'openai' | 'google';
interface Ai { preferredProvider: Provider | null; model: string; autocompleteModel: string; alternativesModel: string; keys: Record<Provider, { set: boolean; last4: string; savedAt: string }>; suggestions: Record<Provider, { fast: string; strong: string; all: string[] }> }
interface Tok { id: string; name: string; createdAt: string; lastUsedAt: string | null }
const LABEL: Record<Provider, string> = { anthropic: 'Anthropic (Claude)', openai: 'OpenAI', google: 'Google (Gemini)' };

export default function Settings() {
  const [ai, setAi] = useState<Ai | null>(null);
  const load = useCallback(() => api<Ai>('GET', '/api/settings/ai').then(setAi, (e: ApiError) => { if (e.status === 401) window.location.href = loginUrl(); }), []);
  useEffect(() => { load(); }, [load]);
  return (
    <>
      <Header />
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <h1 className="mb-6 font-serif text-[24px] font-semibold tracking-[-.02em]">Settings</h1>
        <div className="grid gap-10 md:grid-cols-[180px_1fr]">
        <nav aria-label="Settings sections" className="text-[13px] md:sticky md:top-20 md:self-start">
          <ul className="flex gap-1 md:flex-col">{[['theme-h', 'Appearance'], ['ai-h', 'AI providers'], ['tok-h', 'Access tokens']].map(([id, l]) => <li key={id}><a href={`#${id}`} className="block rounded-md px-2.5 py-1.5 text-mute hover:bg-hover hover:text-ink">{l}</a></li>)}</ul>
        </nav>
        <div className="min-w-0 space-y-12">
        <Appearance />
        <section aria-labelledby="ai-h">
          <h2 id="ai-h" className="scroll-mt-20 font-serif text-xl font-semibold tracking-[-.015em]">AI providers</h2>
          <p className="mt-1 text-sm text-mute">Bring your own key. Keys are encrypted on the server, are never sent back to your browser, and can be deleted any time. Writepad calls the provider from the server, so the key never appears in the page.</p>
          {!ai ? <div className="mt-4 space-y-3" aria-label="Loading"><div className="wp-skel h-16" /><div className="wp-skel h-16" /></div> : (
            <>
              <div className="mt-4 space-y-3">{(Object.keys(LABEL) as Provider[]).map((p) => <ProviderRow key={p} p={p} ai={ai} onChange={setAi} />)}</div>
              <Preferences ai={ai} onChange={setAi} />
            </>
          )}
        </section>
        <Tokens />
      </div></div></main>
    </>
  );
}

function ProviderRow({ p, ai, onChange }: { p: Provider; ai: Ai; onChange: (a: Ai) => void }) {
  const k = ai.keys[p]; const [key, setKey] = useState(''); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null); const [busy, setBusy] = useState(false);
  async function run<T>(fn: () => Promise<T>, ok: (r: T) => string) { setBusy(true); setMsg(null); try { setMsg({ ok: true, text: ok(await fn()) }); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } setBusy(false); }
  return (
    <div className="rounded-xl border border-line bg-panel p-4" data-testid={`provider-${p}`}>
      <div className="flex items-center gap-2"><KeyRound size={15} className="text-mute" /><span className="font-medium">{LABEL[p]}</span>{k.set ? <Badge tone="ok">Connected ...{k.last4}</Badge> : <Badge>Not connected</Badge>}{ai.preferredProvider === p && <Badge tone="accent">Preferred</Badge>}</div>
      <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); run(async () => { const a = await api<Ai>('PUT', `/api/settings/ai/keys/${p}`, { key }); setKey(''); onChange(a); }, () => 'Key saved (encrypted).'); }}>
        <Input type="password" autoComplete="off" aria-label={`${LABEL[p]} API key`} placeholder={k.set ? 'Paste a new key to replace it' : 'Paste your API key'} value={key} onChange={(e) => setKey(e.target.value)} />
        <Button variant="primary" className="whitespace-nowrap" disabled={busy || key.length < 8}>Save key</Button>
      </form>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={busy || !k.set} onClick={() => run(() => api<{ model: string; ms: number }>('POST', '/api/settings/ai/test', { provider: p }), (r) => `Works: ${r.model} answered in ${r.ms} ms.`)}><Zap size={13} /> Test connection</Button>
        <Button size="sm" variant="danger" disabled={busy || !k.set} onClick={() => run(async () => onChange(await api<Ai>('DELETE', `/api/settings/ai/keys/${p}`)), () => 'Key deleted.')}><Trash2 size={13} /> Delete key</Button>
        {msg && <span role={msg.ok ? 'status' : 'alert'} className={`text-xs ${msg.ok ? 'text-ok2' : 'text-bad'}`}>{msg.ok && <Check size={12} className="mr-1 inline" />}{msg.text}</span>}
      </div>
    </div>
  );
}

function Preferences({ ai, onChange }: { ai: Ai; onChange: (a: Ai) => void }) {
  const [f, setF] = useState({ preferredProvider: ai.preferredProvider ?? '', model: ai.model, autocompleteModel: ai.autocompleteModel, alternativesModel: ai.alternativesModel });
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const provider = (f.preferredProvider || null) as Provider | null;
  const names = provider ? ai.suggestions[provider].all : [...new Set(Object.values(ai.suggestions).flatMap((s) => s.all))];
  const connected = (Object.keys(LABEL) as Provider[]).filter((p) => ai.keys[p].set);
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setMsg('');
    try { onChange(await api<Ai>('PUT', '/api/settings/ai', { ...f, preferredProvider: provider })); setMsg('Saved.'); } catch (x) { setErr((x as Error).message); }
  }
  const sel = 'mt-1 w-full rounded-md border border-line bg-bg2 px-2 py-1.5 text-sm text-ink';
  return (
    <form onSubmit={save} className="mt-6 rounded-xl border border-line bg-panel p-4">
      <h3 className="font-semibold">Models</h3>
      <p className="mt-1 text-xs text-mute">Leave a model empty to use the provider's suggested fast model for autocomplete and alternatives, and its stronger one elsewhere. You can type any model id your key can use.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-mute">Preferred provider<select className={sel} value={f.preferredProvider} onChange={(e) => setF({ ...f, preferredProvider: e.target.value as Provider })}><option value="">Automatic (first connected)</option>{connected.map((p) => <option key={p} value={p}>{LABEL[p]}</option>)}</select></label>
        <label className="text-xs text-mute">Preferred model<Input list="wp-models" value={f.model} onChange={(e) => setF({ ...f, model: e.target.value })} placeholder="provider default" className="mt-1" /></label>
        <label className="text-xs text-mute">Autocomplete model (use a fast, cheap one)<Input list="wp-models" value={f.autocompleteModel} onChange={(e) => setF({ ...f, autocompleteModel: e.target.value })} placeholder="provider fast default" className="mt-1" /></label>
        <label className="text-xs text-mute">Alternatives model<Input list="wp-models" value={f.alternativesModel} onChange={(e) => setF({ ...f, alternativesModel: e.target.value })} placeholder="provider fast default" className="mt-1" /></label>
      </div>
      <datalist id="wp-models">{names.map((n) => <option key={n} value={n} />)}</datalist>
      <ErrorText>{err}</ErrorText>
      <div className="mt-3 flex items-center gap-3"><Button variant="primary">Save preferences</Button>{msg && <span className="text-xs text-ok2">{msg}</span>}</div>
    </form>
  );
}

function Tokens() {
  const [toks, setToks] = useState<Tok[]>([]); const [name, setName] = useState(''); const [fresh, setFresh] = useState<string | null>(null); const [err, setErr] = useState('');
  const load = useCallback(() => api<{ tokens: Tok[] }>('GET', '/api/tokens').then((d) => setToks(d.tokens), () => {}), []);
  useEffect(() => { load(); }, [load]);
  async function create(e: React.FormEvent) { e.preventDefault(); setErr(''); try { const t = await api<{ token: string }>('POST', '/api/tokens', { name }); setFresh(t.token); setName(''); load(); } catch (x) { setErr((x as Error).message); } }
  return (
    <section aria-labelledby="tok-h">
      <h2 id="tok-h" className="scroll-mt-20 font-serif text-xl font-semibold tracking-[-.015em]">Access tokens</h2>
      <p className="mt-1 text-sm text-mute">For the command line, the MCP server and other agents. A token acts as you, so treat it like a password. It is shown once and only its hash is stored.</p>
      <form onSubmit={create} className="mt-3 flex gap-2"><Input aria-label="Token name" placeholder="e.g. Claude Desktop" value={name} onChange={(e) => setName(e.target.value)} /><Button variant="primary" disabled={!name.trim()}>Create token</Button></form>
      <ErrorText>{err}</ErrorText>
      {fresh && <div role="status" className="mt-3 rounded-lg border border-ok/50 bg-ok/10 p-3 text-sm"><p className="mb-1 text-xs text-ok2">Copy it now. You will not see it again.</p><code className="break-all text-xs" data-testid="new-token">{fresh}</code></div>}
      <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-panel">
        {toks.length === 0 && <li className="p-4 text-sm text-mute">No tokens yet.</li>}
        {toks.map((t) => <li key={t.id} className="flex items-center gap-3 px-4 py-2.5 text-sm"><span className="font-medium">{t.name}</span><span className="text-xs text-mute">created {timeAgo(t.createdAt)}, {t.lastUsedAt ? `used ${timeAgo(t.lastUsedAt)}` : 'never used'}</span><Button size="sm" variant="danger" className="ml-auto" onClick={() => api('DELETE', `/api/tokens/${t.id}`).then(load)}>Revoke</Button></li>)}
      </ul>
    </section>
  );
}

/** Fixed swatches on purpose: each card previews its own theme, whatever theme is active now. */
const SWATCH = {
  light: { bar: '#efebe2', page: '#fdfcf9', line: '#e3ddd0', ink: '#2a2620', accent: '#b9511a' },
  dark: { bar: '#1a1918', page: '#272524', line: '#3b3836', ink: '#ece7de', accent: '#f0a04b' },
} as const;
function Preview({ t }: { t: 'light' | 'dark' }) {
  const c = SWATCH[t];
  return (
    <div aria-hidden className="h-[74px] overflow-hidden rounded-md border" style={{ background: c.page, borderColor: c.line }}>
      <div className="flex h-3.5 items-center gap-1 px-1.5" style={{ background: c.bar, borderBottom: `1px solid ${c.line}` }}><i className="h-1 w-1 rounded-full" style={{ background: c.accent }} /><i className="h-1 w-6 rounded" style={{ background: c.line }} /></div>
      <div className="flex h-full"><div className="w-1/4" style={{ background: c.bar, borderRight: `1px solid ${c.line}` }} /><div className="flex-1 space-y-1 p-2"><div className="h-1.5 w-2/5 rounded" style={{ background: c.ink }} /><div className="h-1 w-full rounded" style={{ background: c.line }} /><div className="h-1 w-4/5 rounded" style={{ background: c.line }} /><div className="h-1 w-1/3 rounded" style={{ background: c.accent }} /></div></div>
    </div>
  );
}
function Appearance() {
  const { pref, resolved, setPref } = useTheme();
  const [mounted, setMounted] = useState(false); useEffect(() => setMounted(true), []); // what the device uses is known only in the browser
  return (
    <section aria-labelledby="theme-h" data-testid="theme-setting">
      <h2 id="theme-h" className="scroll-mt-20 font-serif text-xl font-semibold tracking-[-.015em]">Appearance</h2>
      <p className="mt-1 text-sm text-mute">Light, Dark, or follow your device. Your choice is remembered on this device{mounted && pref === 'system' ? ` (your device is using ${resolved} right now)` : ''}.</p>
      <div role="radiogroup" aria-label="Theme" className="mt-3 grid gap-3 sm:grid-cols-3">
        {THEMES.map((t) => {
          const on = pref === t.id;
          return (
            <button key={t.id} type="button" role="radio" aria-checked={on} data-theme-choice={t.id} onClick={() => setPref(t.id)}
              className={`rounded-lg border p-2 text-left transition ${on ? 'border-accent bg-soft ring-1 ring-accent/50' : 'border-line bg-panel hover:border-line2'}`}>
              {t.id === 'system' ? (
                <div className="grid h-[74px] grid-cols-2 overflow-hidden rounded-md"><div className="[&>div]:h-full"><Half t="light" /></div><div className="[&>div]:h-full"><Half t="dark" /></div></div>
              ) : <Preview t={t.id} />}
              <div className="mt-2 flex items-center justify-between px-0.5 text-sm font-medium">{t.label}{on && <Check size={14} className="text-accent" />}</div>
            </button>
          );
        })}
      </div>
      <FontChoice />
    </section>
  );
}
function FontChoice() {
  const { prefs, update, reset } = useEditorPrefs();
  return (
    <div className="mt-8">
      <h3 className="text-[15px] font-semibold tracking-tight">Writing area</h3>
      <p className="mt-1 text-sm text-mute">Font, size, spacing and colours for Preview and Markdown. You can also change them while writing, from the bar above the page (next to Bold and Italic).</p>
      <div className="mt-4 max-w-xl rounded-lg border border-line bg-panel p-4"><TypographyControls prefs={prefs} update={update} reset={reset} /></div>
    </div>
  );
}
function Half({ t }: { t: 'light' | 'dark' }) {
  const c = SWATCH[t];
  return <div aria-hidden style={{ background: c.page }} className="p-2"><div className="mb-1 h-1.5 w-3/5 rounded" style={{ background: c.ink }} /><div className="mb-1 h-1 rounded" style={{ background: c.line }} /><div className="h-1 w-1/2 rounded" style={{ background: c.accent }} /></div>;
}
