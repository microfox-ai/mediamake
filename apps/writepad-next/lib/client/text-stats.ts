/** Word count that works for any script: runs of letters/digits (with inner apostrophes and hyphens). */
export function countWords(md: string): number {
  const body = md.replace(/^---\n[\s\S]*?\n---\n?/, '').replace(/```[\s\S]*?```/g, ' ');
  return body.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
}
export const readingMinutes = (words: number) => Math.max(1, Math.round(words / 230));

export interface Heading { level: number; text: string; line: number; index: number }
/** Headings outside code fences, with their 1-based line numbers. */
export function outline(md: string): Heading[] {
  const out: Heading[] = []; let fence = false; let index = 0;
  md.split(/\r?\n/).forEach((line, i) => {
    if (/^\s{0,3}(```|~~~)/.test(line)) { fence = !fence; return; }
    if (fence) return;
    const m = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (m) out.push({ level: m[1].length, text: m[2], line: i + 1, index: index++ });
  });
  return out;
}
