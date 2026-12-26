import { dirname, join } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const eslint = new ESLint({ cwd: repoRoot });

async function reportedRules(filePath, code) {
  const [result] = await eslint.lintText(code, { filePath: join(repoRoot, filePath) });
  return result.messages.map((message) => message.ruleId);
}

const page = 'frontend/app/page.tsx';
const service = 'backend/src/app.module.ts';

const rejected = [
  ['VX05', page, "import { cookies } from 'next/headers';\nexport const read = cookies;", 'no-restricted-imports'],
  ['VX05', page, "import Image from 'next/image';\nexport const Photo = Image;", 'no-restricted-imports'],
  ['VX05', page, "'use server';\nexport const value = 1;", 'no-restricted-syntax'],
  ['VX06', page, 'export default function Page() { return <p style={{ color: "red" }} />; }', 'no-restricted-syntax'],
  ['VX06', page, 'export default function Page() { return <p dangerouslySetInnerHTML={{ __html: "x" }} />; }', 'no-restricted-syntax'],
  ['VX06', page, 'export default function Page() { return <p {...{ dangerouslySetInnerHTML: { __html: "x" } }} />; }', 'no-restricted-syntax'],
  ['VX06', page, 'export const props = { "dangerouslySetInnerHTML": { __html: "x" } };', 'no-restricted-syntax'],
  ['VX06', page, 'export const set = (element: HTMLElement) => { element.innerHTML = "x"; };', 'no-restricted-syntax'],
  ['VX06', page, 'export const set = (element: HTMLElement) => { element.outerHTML += "x"; };', 'no-restricted-syntax'],
  ['VX06', page, 'export const set = (element: HTMLElement) => { element["innerHTML"] = "x"; };', 'no-restricted-syntax'],
  ['VX06', page, 'export const add = (element?: HTMLElement) => element?.insertAdjacentHTML("beforeend", "x");', 'no-restricted-syntax'],
  ['VX06', page, '/* eslint-disable */\nexport default function Page() { return <p style={{}} />; }', 'no-restricted-syntax'],
  ['V33', service, 'export const run = (db: { $queryRawUnsafe(sql: string): unknown }) => db.$queryRawUnsafe("x");', 'no-restricted-properties'],
];

for (const [id, filePath, code, rule] of rejected) {
  test(`${id} ESLint reports ${rule} for ${code.split('\n')[0]}`, async () => {
    assert.ok((await reportedRules(filePath, code)).includes(rule));
  });
}

test('VX06 ESLint accepts reading innerHTML', async () => {
  assert.deepEqual(await reportedRules(page, 'export const read = (element: HTMLElement) => element.innerHTML;'), []);
});

test('VX06 ESLint accepts a page styled with classes', async () => {
  assert.deepEqual(await reportedRules(page, 'export default function Page() { return <p className="p-4" />; }'), []);
});
