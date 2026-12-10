/*
 * What sucrase makes of `import('x')`: a require inside a promise. Left as it is, the compiler
 * would fetch every file a project could import, up front (the typokinetics shelf names 74 styles
 * that way). `__lazy("x")` instead loads the file when the code calls it (compile.ts).
 */

const LAZY = /Promise\.resolve\(\)\.then\(\(\) => _interopRequireWildcard\(require\((['"])([^'"]+)\1\)\)\)/g;

/** Sucrase's form of `import('x')` → `__lazy("x")`; every other require is left. Returns the code and the lazy specs. */
export const splitLazy = (code: string): { code: string; lazy: string[] } => {
  const lazy: string[] = [];
  const out = code.replace(LAZY, (_, _quote, spec: string) => {
    lazy.push(spec);
    return `__lazy(${JSON.stringify(spec)})`;
  });
  return { code: out, lazy };
};
