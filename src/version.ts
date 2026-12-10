import { readFileSync } from 'node:fs';

/**
 * The package version. Both `src/version.ts` and the bundled `dist/*.js` sit exactly one
 * folder below package.json, so the same relative URL works in development and when installed.
 */
export const VERSION: string = (() => {
  try {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
      version?: string;
    };
    return pkg.version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
})();
