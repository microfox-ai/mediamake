// Writes vectors/*.json. Expected values are authored here by hand (and, for hashes,
// computed with Node's own crypto), never copied from the Rust output, so the Rust
// code is checked against an independent source.
// Run: node scripts/gen-vectors.mjs
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'vectors');
mkdirSync(out, { recursive: true });
const write = (name, data) =>
  writeFileSync(join(out, `${name}.json`), JSON.stringify(data, null, 2) + '\n');

// ---------- paths ----------
const ok = (id, input) => ({ id, input, ok: true });
const bad = (id, input, error) => ({ id, input, ok: false, error });
const rep = (s, n) => Array(n).fill(s).join('/');

write('paths', [
  ok('p01', 'chapters/one.md'),
  ok('p02', 'a'),
  ok('p03', 'Books/Book 1/Arc 1/Chapter 1.md'),
  ok('p04', 'world/characters/élise.md'),
  ok('p05', '日本語/章.md'),
  ok('p06', '.writepad/project.toml'),
  ok('p07', 'notes/v1.2.final.md'),
  ok('p08', 'a-b_c/d~e.md'),
  ok('p09', 'CONSOLE/readme.md'),
  ok('p10', 'x/aux1.md'),
  ok('p11', rep('d', 64)),
  ok('p12', 'a'.repeat(255)),
  ok('p13', 'songs/🎵.md'),
  ok('p14', [ 'a'.repeat(255), 'b'.repeat(255), 'c'.repeat(255), 'd'.repeat(250) ].join('/')),
  ok('p15', 'é'.repeat(127)),
  bad('e01', '', 'empty'),
  bad('e02', 'a\u0000b', 'control_char'),
  bad('e03', 'a\nb', 'control_char'),
  bad('e04', 'a\\b', 'backslash'),
  bad('e05', '\\\\server\\share\\x', 'backslash'),
  bad('e06', '/etc/passwd', 'absolute'),
  bad('e07', '//server/share/x', 'absolute'),
  bad('e08', 'C:/Users/x', 'drive_letter'),
  bad('e09', 'c:x', 'drive_letter'),
  bad('e10', '../secret', 'dot_segment'),
  bad('e11', 'a/../b', 'dot_segment'),
  bad('e12', 'a/./b', 'dot_segment'),
  bad('e13', '..', 'dot_segment'),
  bad('e14', '.', 'dot_segment'),
  bad('e15', 'a//b', 'empty_segment'),
  bad('e16', 'a/b/', 'empty_segment'),
  bad('e17', 'ab:c/d', 'invalid_char'),
  bad('e18', 'a/b?c', 'invalid_char'),
  bad('e19', 'a/b*c', 'invalid_char'),
  bad('e20', 'a/<x>', 'invalid_char'),
  bad('e21', 'a/"q"', 'invalid_char'),
  bad('e22', 'a|b', 'invalid_char'),
  bad('e23', 'a/b.', 'trailing_dot_or_space'),
  bad('e24', 'a/b ', 'trailing_dot_or_space'),
  bad('e25', 'a /b', 'trailing_dot_or_space'),
  bad('e26', 'CON', 'reserved_name'),
  bad('e27', 'con.txt', 'reserved_name'),
  bad('e28', 'dir/NUL', 'reserved_name'),
  bad('e29', 'aux.md', 'reserved_name'),
  bad('e30', 'COM1.md', 'reserved_name'),
  bad('e31', 'LPT9', 'reserved_name'),
  bad('e32', 'prn.tar.gz', 'reserved_name'),
  bad('e33', 'é'.repeat(128), 'segment_too_long'),
  bad('e34', 'a'.repeat(256), 'segment_too_long'),
  bad('e35', Array(5).fill('b'.repeat(250)).join('/'), 'path_too_long'),
  bad('e36', rep('d', 65), 'too_deep'),
  bad('e37', '/', 'absolute'),
  bad('e38', 'a/\u007f', 'control_char'),
  // Bidi controls make "gnp.exe" read as "exe.png": never allowed in a name.
  bad('e39', 'a/photo\u202Egnp.exe', 'bidi_control'),
  bad('e40', 'a\u200Eb.md', 'bidi_control'),
  bad('e41', '\u200Fa.md', 'bidi_control'),
  bad('e42', 'chapter\u061C.md', 'bidi_control'),
  bad('e43', 'x/\u2066y\u2069.md', 'bidi_control'),
  bad('e44', 'x/\u202Ay.md', 'bidi_control'),
  bad('e45', 'x/\u202By.md', 'bidi_control'),
  bad('e46', 'x/\u202Cy.md', 'bidi_control'),
  bad('e47', 'x/\u202Dy.md', 'bidi_control'),
  bad('e48', 'x/\u2067y.md', 'bidi_control'),
  bad('e49', 'x/\u2068y.md', 'bidi_control'),
  // C1 control characters
  bad('e50', 'a/\u0085b.md', 'control_char'),
  bad('e51', 'a/\u009Fb.md', 'control_char'),
  // More Windows device names
  bad('e52', 'a/COM0.md', 'reserved_name'),
  bad('e53', 'lpt0', 'reserved_name'),
  bad('e54', 'CONIN$', 'reserved_name'),
  bad('e55', 'out/conout$.txt', 'reserved_name'),
  bad('e56', 'COM\u00B9.md', 'reserved_name'),
  bad('e57', 'LPT\u00B2', 'reserved_name'),
  bad('e58', 'x/com\u00B3.tar.gz', 'reserved_name'),
  bad('e59', 'x/CON .txt', 'reserved_name'),
  bad('e60', 'x/nul  .md', 'reserved_name'),
  // Near misses and look-alikes stay valid
  ok('p60', 'COM10.md'),
  ok('p61', 'LPT10/notes.md'),
  ok('p62', 'CONIN/a.md'),
  ok('p63', 'my CON.md'),
  ok('p64', 'COM\u00B9a.md'),
  ok('p65', 'a\u200Db.md'), // zero-width joiner is used by real scripts and emoji; allowed
  ok('p66', 'Ünïcödé/Ça va.md'),
  ok('p67', 'عربي/فصل.md'), // right-to-left text itself is fine; only the invisible overrides are not
  ok('p68', 'שלום/עולם.md'),
]);

// ---------- hashes (expected values from Node's crypto) ----------
const sha = s => createHash('sha256').update(s, 'utf8').digest('hex');
// Two well-known constants double-check Node itself.
if (sha('') !== 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855') throw new Error('bad empty hash');
if (sha('abc') !== 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad') throw new Error('bad abc hash');
const hashInputs = [
  ['h01', ''],
  ['h02', 'abc'],
  ['h03', 'hello world'],
  ['h04', 'é'],
  ['h05', 'e\u0301'], // same letter, different bytes: must hash differently from h04
  ['h06', '日本語🎵'],
  ['h07', 'line1\r\nline2\n'],
  ['h08', 'x'.repeat(100000)],
];
write('hash', hashInputs.map(([id, input]) => ({ id, input, sha256: sha(input) })));

// ---------- line diffs (hand-authored) ----------
const h = (tag, os, ol, ns, nl) => ({ tag, old_start: os, old_len: ol, new_start: ns, new_len: nl });
write('diff', [
  { id: 'd01', a: 'a\nb\nc\n', b: 'a\nb\nc\n', hunks: [h('equal', 0, 3, 0, 3)] },
  { id: 'd02', a: '', b: '', hunks: [] },
  { id: 'd03', a: 'a\nb\n', b: 'a\nb\nc\n', hunks: [h('equal', 0, 2, 0, 2), h('insert', 2, 0, 2, 1)] },
  { id: 'd04', a: 'a\nb\nc\n', b: 'a\nc\n', hunks: [h('equal', 0, 1, 0, 1), h('delete', 1, 1, 1, 0), h('equal', 2, 1, 1, 1)] },
  { id: 'd05', a: 'a\nb\nc\n', b: 'a\nB\nc\n', hunks: [h('equal', 0, 1, 0, 1), h('replace', 1, 1, 1, 1), h('equal', 2, 1, 2, 1)] },
  { id: 'd06', a: '', b: 'x\ny\n', hunks: [h('insert', 0, 0, 0, 2)] },
  { id: 'd07', a: 'x\ny\n', b: '', hunks: [h('delete', 0, 2, 0, 0)] },
  { id: 'd08', a: 'a\nb', b: 'a\nb\n', hunks: [h('equal', 0, 1, 0, 1), h('replace', 1, 1, 1, 1)] },
  { id: 'd09', a: 'a\r\nb\r\n', b: 'a\nb\n', hunks: [h('replace', 0, 2, 0, 2)] },
  { id: 'd10', a: 'é\n日本\n', b: 'é\n日本語\n', hunks: [h('equal', 0, 1, 0, 1), h('replace', 1, 1, 1, 1)] },
  { id: 'd11', a: 'b\n', b: 'a\nb\n', hunks: [h('insert', 0, 0, 0, 1), h('equal', 0, 1, 1, 1)] },
  {
    id: 'd12',
    a: '1\n2\n3\n4\n5\n',
    b: '1\n3\n4\nX\n5\n',
    hunks: [h('equal', 0, 1, 0, 1), h('delete', 1, 1, 1, 0), h('equal', 2, 2, 1, 2), h('insert', 4, 0, 3, 1), h('equal', 4, 1, 4, 1)],
  },
]);

// ---------- markdown blocks (hand-authored: kind + exact source text of each block) ----------
const b = (kind, text) => ({ kind, text });
write('blocks', [
  { id: 'b01', md: '# Title\n\nSome text.\n', blocks: [b('heading', '# Title'), b('paragraph', 'Some text.')] },
  { id: 'b02', md: 'para one\n\npara two\n', blocks: [b('paragraph', 'para one'), b('paragraph', 'para two')] },
  { id: 'b03', md: '- a\n- b\n\n- c\n', blocks: [b('list', '- a\n- b\n\n- c')] },
  { id: 'b04', md: '```rust\nfn main() {}\n```\n', blocks: [b('code', '```rust\nfn main() {}\n```')] },
  { id: 'b05', md: '> quote\n> more\n', blocks: [b('blockquote', '> quote\n> more')] },
  { id: 'b06', md: '---\ntitle: x\n---\n\n# H\n', blocks: [b('metadata', '---\ntitle: x\n---'), b('heading', '# H')] },
  { id: 'b07', md: '| a | b |\n|---|---|\n| 1 | 2 |\n', blocks: [b('table', '| a | b |\n|---|---|\n| 1 | 2 |')] },
  { id: 'b08', md: '<div>\nhi\n</div>\n\npara\n', blocks: [b('html', '<div>\nhi\n</div>'), b('paragraph', 'para')] },
  { id: 'b09', md: 'a\n\n---\n\nb\n', blocks: [b('paragraph', 'a'), b('rule', '---'), b('paragraph', 'b')] },
  { id: 'b10', md: 'Text[^1]\n\n[^1]: Note.\n', blocks: [b('paragraph', 'Text[^1]'), b('footnote', '[^1]: Note.')] },
  { id: 'b11', md: 'See [a].\n\n[a]: http://x.test\n', blocks: [b('paragraph', 'See [a].'), b('raw', '[a]: http://x.test')] },
  { id: 'b12', md: '# T\r\n\r\ntext\r\n', blocks: [b('heading', '# T'), b('paragraph', 'text')] },
  { id: 'b13', md: '', blocks: [] },
  { id: 'b14', md: '\n\n', blocks: [] },
  { id: 'b15', md: '1. one\n   ```\n   code\n   ```\n2. two\n', blocks: [b('list', '1. one\n   ```\n   code\n   ```\n2. two')] },
  { id: 'b16', md: '# 章\n\n日本語の段落。\n', blocks: [b('heading', '# 章'), b('paragraph', '日本語の段落。')] },
  { id: 'b17', md: 'Title\n=====\n\ntext\n', blocks: [b('heading', 'Title\n====='), b('paragraph', 'text')] },
  { id: 'b18', md: '    code\n', blocks: [b('code', '    code')] },
]);

console.log('vectors written to', out);
