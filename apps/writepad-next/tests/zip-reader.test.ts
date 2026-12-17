import { describe, expect, it } from 'vitest';
import { crc32, deflateRawSync } from 'node:zlib';
import { EXCHANGE_LIMITS, readZip, writeZip } from '@/lib/server/services/exchange';

/**
 * A ZIP builder with every header field under the test's control, so each branch of the reader is pinned by a file that
 * differs from a good one in exactly one way. (Reader is the security boundary for uploaded files.)
 */
interface E { name: string; data: Buffer; method?: number; flags?: number; extra?: number; comment?: number; usize?: number; crc?: number; lhSig?: number; cdSig?: number; localExtra?: number }
const u16 = (n: number) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
function build(entries: E[], o: { eocdComment?: number; trailing?: number; count?: number } = {}): Buffer {
  const parts: Buffer[] = []; const cd: Buffer[] = []; let off = 0;
  for (const e of entries) {
    const method = e.method ?? 0; const body = method === 8 ? deflateRawSync(e.data) : e.data; const name = Buffer.from(e.name); const crc = e.crc ?? crc32(e.data);
    const local = Buffer.concat([u32(e.lhSig ?? 0x04034b50), u16(20), u16(e.flags ?? 0), u16(method), u16(0), u16(0), u32(crc), u32(body.length), u32(e.usize ?? e.data.length), u16(name.length), u16(e.localExtra ?? 0), name, Buffer.alloc(e.localExtra ?? 0, 1)]);
    parts.push(local, body);
    cd.push(Buffer.concat([u32(e.cdSig ?? 0x02014b50), u16(20), u16(20), u16(e.flags ?? 0), u16(method), u16(0), u16(0), u32(crc), u32(body.length), u32(e.usize ?? e.data.length), u16(name.length), u16(e.extra ?? 0), u16(e.comment ?? 0), u16(0), u16(0), u32(0), u32(off), name, Buffer.alloc((e.extra ?? 0) + (e.comment ?? 0), 2)]));
    off += local.length + body.length;
  }
  const dir = Buffer.concat(cd); const c = o.count ?? entries.length;
  return Buffer.concat([...parts, dir, u32(0x06054b50), u16(0), u16(0), u16(c), u16(c), u32(dir.length), u32(off), u16(o.eocdComment ?? 0), Buffer.alloc(o.eocdComment ?? 0, 3), Buffer.alloc(o.trailing ?? 0, 4)]);
}
const f = (name: string, text = 'hello') => ({ name, data: Buffer.from(text) });
const fails = (b: Buffer, re: RegExp) => { try { readZip(b); } catch (e) { expect(String((e as Error).message)).toMatch(re); expect((e as { code: string }).code).toBe('bad_zip'); return; } throw new Error('readZip accepted a file it should refuse'); };

describe('readZip', () => {
  it('reads stored and deflated entries and skips directory entries', () => {
    const out = readZip(build([f('a.md', 'stored'), { ...f('b.md', 'deflated '.repeat(50)), method: 8 }, { name: 'dir/', data: Buffer.alloc(0) }]));
    expect(out.map((e) => [e.name, e.data.toString()])).toEqual([['a.md', 'stored'], ['b.md', 'deflated '.repeat(50)]]);
  });
  it('steps over extra fields and comments in the central and local headers, so every following entry is read', () => {
    const out = readZip(build([{ ...f('a.md', 'one'), extra: 5, comment: 7, localExtra: 9 }, { ...f('b.md', 'two'), extra: 3 }, f('c.md', 'three')]));
    expect(out.map((e) => e.data.toString())).toEqual(['one', 'two', 'three']);
  });
  it('finds the end record behind a trailing comment, but not beyond the 64 KB search window', () => {
    expect(readZip(build([f('a.md')], { eocdComment: 100 }))).toHaveLength(1);
    expect(readZip(build([f('a.md')], { eocdComment: 60_000 }))).toHaveLength(1);
    fails(build([f('a.md')], { trailing: 70_000 }), /not a ZIP/);
    fails(Buffer.from('this is plainly not a zip file at all'), /not a ZIP/);
    fails(Buffer.alloc(0), /not a ZIP/);
  });
  it('refuses encrypted entries, unknown compression and bad signatures', () => {
    fails(build([{ ...f('a.md'), flags: 1 }]), /Encrypted/);
    fails(build([{ ...f('a.md'), method: 12 }]), /Unsupported ZIP compression/);
    fails(build([{ ...f('a.md'), cdSig: 0x12345678 }]), /damaged/);
    fails(build([{ ...f('a.md'), lhSig: 0x12345678 }]), /damaged/);
  });
  it('refuses a body that does not match its recorded size or checksum, or a deflate stream that is garbage', () => {
    fails(build([{ ...f('a.md', 'hello'), usize: 4 }]), /damaged/);
    fails(build([{ ...f('a.md', 'hello'), crc: 123 }]), /"a.md" is damaged/);
    const garbage = build([{ ...f('a.md', 'x'.repeat(100)), method: 8 }]); garbage[40] ^= 0xff; garbage[41] ^= 0xff;
    fails(garbage, /damaged/);
  });
  it('counts entries: 1,001 (the limit plus the manifest) is read, 1,002 is refused', () => {
    const many = (n: number) => build(Array.from({ length: n }, (_, i) => f(`f${i}.md`, 'x')));
    expect(readZip(many(EXCHANGE_LIMITS.entries + 1))).toHaveLength(EXCHANGE_LIMITS.entries + 1);
    fails(many(EXCHANGE_LIMITS.entries + 2), /Too many files/);
  });
  it('limits the file itself: the cap is accepted and one byte over is refused', () => {
    const ok = build([f('a.md')], { trailing: 0 }); const pad = EXCHANGE_LIMITS.zipBytes - ok.length;
    expect(() => readZip(build([f('a.md')], { eocdComment: Math.min(pad, 65_000) }))).not.toThrow();
    fails(Buffer.concat([ok, Buffer.alloc(EXCHANGE_LIMITS.zipBytes - ok.length + 1)]), /too large/);
  });
  it('limits one entry and the unpacked total before inflating anything', () => {
    fails(build([{ ...f('big.md'), usize: EXCHANGE_LIMITS.entryBytes + 1 }]), /"big.md" is too large/);
    // real, highly compressible entries (a few KB each in the file, 2 MB each unpacked): 20 hit the total exactly, 21 cross it
    const per = EXCHANGE_LIMITS.entryBytes; const mk = (n: number) => build(Array.from({ length: n }, (_, i) => ({ name: `b${i}.md`, data: Buffer.alloc(per, 97), method: 8 })));
    const fit = Math.floor(EXCHANGE_LIMITS.totalBytes / per);
    expect(readZip(mk(fit))).toHaveLength(fit);
    fails(mk(fit + 1), /too large when unpacked/);
  });
  it('round-trips with the writer, including text that does not compress and names with non-ASCII letters', () => {
    const entries = [{ name: 'naïve ✓.md', data: Buffer.from('é'.repeat(300)) }, { name: 'tiny.md', data: Buffer.from('x') }, { name: 'empty.md', data: Buffer.alloc(0) }];
    const back = readZip(writeZip(entries));
    expect(back.map((e) => [e.name, e.data.toString()])).toEqual(entries.map((e) => [e.name, e.data.toString()]));
  });
});
