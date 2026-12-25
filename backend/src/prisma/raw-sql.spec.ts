import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';

const ROOTS = ['src', 'prisma'];
const GENERATED = join('src', 'generated') + sep;
const UNSAFE_SQL = /\$(?:queryRaw|executeRaw)Unsafe\b|\bPrisma\.raw\s*\(/;

function sourceFiles(): string[] {
  return ROOTS.flatMap((root) => readdirSync(root, { recursive: true, encoding: 'utf8' }).map((path) => join(root, path))).filter(
    (path) => path.endsWith('.ts') && !path.endsWith('.spec.ts') && !path.startsWith(GENERATED),
  );
}

describe('raw SQL', () => {
  it.each(['prisma.$queryRawUnsafe(sql)', 'tx.$executeRawUnsafe(sql)', 'Prisma.raw(order)'])('V33 recognises %s as unsafe', (code) => {
    expect(UNSAFE_SQL.test(code)).toBe(true);
  });

  it('V33 is never built from strings in the backend sources', () => {
    const files = sourceFiles();
    expect(files).toContain(join('src', 'auctions', 'auctions.service.ts'));
    expect(files.filter((path) => UNSAFE_SQL.test(readFileSync(path, 'utf8')))).toEqual([]);
  });
});
