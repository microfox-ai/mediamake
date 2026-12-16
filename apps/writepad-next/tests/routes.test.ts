import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => { const p = path.join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
}
const routes = walk(path.join(__dirname, '../app/api')).filter((f) => /route\.ts$/.test(f));

describe('every API route is built with defineRoute', () => {
  it('finds routes', () => expect(routes.length).toBeGreaterThan(10));
  for (const file of routes) {
    it(path.relative(path.join(__dirname, '..'), file), () => {
      const src = readFileSync(file, 'utf8');
      const exported = [...src.matchAll(/export (?:const|async function|function) (GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g)];
      expect(exported.length).toBeGreaterThan(0);
      for (const m of exported) expect(src, `${m[1]} must be defined with defineRoute`).toMatch(new RegExp(`export const ${m[1]} = defineRoute\\(`));
      expect(src).not.toMatch(/x-client-id|searchParams\.get|req\.json\(\)|request\.json\(\)/); // no hand-rolled input or identity
    });
  }
});
