import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const frontendRoot = join(dirname(fileURLToPath(import.meta.url)), '..', 'frontend');
const skippedDirectories = new Set(['node_modules', '.next', 'coverage', 'out']);
const sourceFile = /\.[cm]?[jt]sx?$/;
const rootConfig = /^[^/]+\.config\.[cm]js$/;
const metadataRoute =
  /^(?:src\/)?app\/(?:.*\/)?(?:sitemap|robots|manifest|(?:icon|apple-icon|opengraph-image|twitter-image)\d*)\.[jt]sx?$/;

const pathRules = [
  { pattern: /^(?:src\/)?app\/(?:.*\/)?route\.[^/]+$/, message: 'Route Handlers are banned (D2).' },
  { pattern: /^(?:src\/)?pages\//, message: 'The Pages Router and its API routes are banned (D2).' },
  { pattern: /^(?:src\/)?middleware\.[^/]+$/, message: 'Middleware is banned, proxy.ts only sets the CSP (D2, D18).' },
  { pattern: /^(?:src\/)?instrumentation\.[^/]+$/, message: 'Server startup code is banned (D2).' },
  { pattern: metadataRoute, message: 'Generated metadata routes are banned, use static files (D2).' },
  { pattern: /\.(?:jsx?|[cm][jt]s)$/, message: 'Use .ts or .tsx, the security lint rules skip other files (D43).' },
];

const contentRules = [
  { files: /^(?:src\/)?proxy\./, pattern: /cookie/i, message: 'proxy.ts must not touch cookies (D2).' },
  { files: sourceFile, pattern: /\.cookies?\b/i, message: 'The frontend never reads or writes cookies (D2, D3).' },
  { files: sourceFile, pattern: /["'`]next\/headers(?:\.js)?["'`]/, message: 'Frontend has no server-side logic (D2).' },
  { files: sourceFile, pattern: /["'`]next\/(?:legacy\/)?image(?:\.js)?["'`]/, message: 'Photos use a plain <img> (D11, D18).' },
  { files: sourceFile, pattern: /["']use server["']/, message: 'Server Actions are banned (D2).' },
];

function listFiles(directory, prefix = '') {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = `${prefix}${entry.name}`;
    if (entry.isDirectory()) {
      return skippedDirectories.has(path) ? [] : listFiles(join(directory, entry.name), `${path}/`);
    }
    return [path];
  });
}

const violations = listFiles(frontendRoot)
  .filter((path) => !rootConfig.test(path))
  .flatMap((path) => {
    const contentRulesForFile = contentRules.filter((rule) => rule.files.test(path));
    const content = contentRulesForFile.length > 0 ? readFileSync(join(frontendRoot, path), 'utf8') : '';
    return [
      ...pathRules.filter((rule) => rule.pattern.test(path)),
      ...contentRulesForFile.filter((rule) => rule.pattern.test(content)),
    ].map((rule) => `frontend/${path}: ${rule.message}`);
  });

for (const violation of violations) {
  console.error(violation);
}
process.exitCode = violations.length > 0 ? 1 : 0;
