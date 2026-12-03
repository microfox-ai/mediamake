/** Types for what the studio's scripts import from skills.mjs (library/sync.ts, notes.ts). */
export type SkillInfo = {
  name: string;
  dir: string;
  moved?: boolean;
  linked?: boolean;
  category: string;
  title?: string;
  variantOf?: string;
  variantRef?: string;
  forkedFrom?: string;
  forked?: string;
  dependsOn: string[];
  mcps: { id: string; need: string; for: string; without: string }[];
  mcpErrors: string[];
  version?: string;
  description: string;
  frontName?: string;
  /** Its store listing from README.md; null when it has none. */
  listing: { description?: string; tags?: string[]; headshot?: string; video?: string; nature?: string; type?: string; source?: string; credit?: string; license?: string } | null;
};
/** An https link and nothing else (a README's `source`), or undefined. */
export function sourceLink(value: unknown): string | undefined;
/** Who made the original, as one line of plain words (a README's `credit`), or undefined. */
export function sourceCredit(value: unknown): string | undefined;
/** A licence's SPDX id or short name (a README's `license`), or undefined. */
export function sourceLicense(value: unknown): string | undefined;
/** How a skill's README stands on crediting its source: problems to fix, and notes. */
export function sourceChecks(dir: string, at?: string): ({ problem: string; note?: undefined } | { note: string; problem?: undefined })[];
export const TEXT_FILE: RegExp;
export function frontmatter(file: string): { name?: string; description?: string; version?: string; metadata: Record<string, string> };
export function skillAt(name: string, dir: string, where?: { moved?: boolean; linked?: boolean; upstream?: unknown }): SkillInfo;
export function checks(skill: SkillInfo): { problems: string[]; notes: string[] };
export function lineProblems(line: string): string[];
export function lessonProblems(skill: SkillInfo): string[];
export const NOTES_LINE: string;
export function workspaceRoot(): string;
export function ownSkillsDir(): string;
export function userSkillsDir(): string;
export function ownSkills(): (SkillInfo & { own: true })[];
export function linkOwn(name: string): string;
/** What `skills.mjs tidy` would do to your own skills and links (each step's run() does it), and what it leaves for you. */
export function tidySteps(): { steps: { what: string; run: () => void }[]; notes: string[] };
/** The registry skills.json is built from (mediamake.skills/v1): every skill in the repo, as the site reads them. */
export function registry(skills?: SkillInfo[]): { schema: string; categories: { id: string; about: string; prefix?: string; suffix?: string; internal?: boolean }[]; skills: { name: string; [k: string]: unknown }[] };
