import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
let workdir;

function writeFrontendFile(path, content) {
  const target = join(workdir, 'frontend', path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content);
}

function runCheck() {
  return spawnSync(process.execPath, [join(workdir, 'scripts/check-frontend.mjs')], { encoding: 'utf8' });
}

beforeEach(() => {
  workdir = mkdtempSync(join(tmpdir(), 'golabex-check-frontend-'));
  mkdirSync(join(workdir, 'scripts'));
  copyFileSync(join(repoRoot, 'scripts/check-frontend.mjs'), join(workdir, 'scripts/check-frontend.mjs'));
  writeFrontendFile('app/page.tsx', 'export default function Page() { return null; }');
  writeFrontendFile('proxy.ts', "import { NextResponse } from 'next/server';");
  writeFrontendFile('jest.config.cjs', 'module.exports = {};');
  writeFrontendFile('node_modules/next/headers.js', "require('next/headers')");
});

afterEach(() => {
  rmSync(workdir, { recursive: true, force: true });
});

test('VX05 accepts a frontend without server-side logic', () => {
  const result = runCheck();
  assert.equal(result.stderr, '');
  assert.equal(result.status, 0);
});

const banned = [
  ['app/route.ts', 'export function GET() {}'],
  ['app/admin/export/route.tsx', 'export function GET() {}'],
  ['src/app/route.js', 'export function GET() {}'],
  ['pages/api/login.ts', 'export default function handler() {}'],
  ['pages/index.tsx', 'export default function Page() { return null; }'],
  ['middleware.ts', 'export function middleware() {}'],
  ['proxy.ts', "export function proxy(request) { return request.cookies.get('session'); }"],
  ['proxy.ts', "export function proxy(request) { return request.headers.get('cookie'); }"],
  ['lib/session.ts', "document.cookie = 'theme=dark';"],
  ['lib/session.ts', "const { cookies } = await import('next/headers');"],
  ['components/photo.tsx', "import Image from 'next/legacy/image';"],
  ['app/actions.ts', "'use server';"],
  ['app/actions.ts', 'export async function save() { "use server"; }'],
  ['components/widget.jsx', 'export const Widget = () => <p style={{}} />;'],
  ['lib/helper.mts', 'export {};'],
];

for (const [path, content] of banned) {
  test(`VX05 rejects ${path} with ${content}`, () => {
    writeFrontendFile(path, content);
    const result = runCheck();
    assert.equal(result.status, 1);
    assert.ok(result.stderr.startsWith(`frontend/${path}: `), result.stderr);
  });
}
