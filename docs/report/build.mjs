import { execFile, execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

const IMAGES = {
  pandoc: 'pandoc/core:3.8@sha256:c7127705b9d84c1b4acbbe411a86e3a6d67ac57870654dc378b6fe636ab747df',
  mermaid: 'minlag/mermaid-cli:11.12.0@sha256:bad64c9d9ad917c8dfbe9d9e9c162b96f6615ff019b37058638d16eb27ce7783',
  plantuml: 'plantuml/plantuml:1.2025.10@sha256:88e00271ee81ad30adef459fe640977f30a66d8049239465580c986247753ed5',
  office: 'golabex/report-office',
};

const DIAGRAMS = {
  '02-architektura.md': ['architektura', 'logowanie-mfa', 'oferta', 'platnosc', 'upload'],
  '05-baza-danych.md': ['model-danych', 'stany-aukcji'],
  '11-scenariusz-wdrozenia.md': ['wdrozenie'],
};

const ENTITY_FIGURES = {
  'model-konta': {
    direction: 'LR',
    entities: ['users', 'sessions', 'refresh_tokens', 'email_tokens', 'mfa_recovery_codes', 'breeder_applications', 'security_events'],
  },
  'model-aukcje': {
    direction: 'TB',
    entities: ['pigeons', 'auctions', 'auction_photos', 'auction_revisions', 'bids', 'payments', 'payment_checkout_sessions', 'reports'],
  },
};

const COMPACT = {
  architektura: '{"flowchart": {"rankSpacing": 20}}',
  oferta: '{"sequence": {"width": 120, "actorMargin": 50}}',
};

const KEEP_ROWS = 's|<w:tr>|<w:tr><w:trPr><w:cantSplit/></w:trPr>|g; s|</w:trPr><w:trPr>||g';

const docs = resolve(import.meta.dirname, '..');
const repo = resolve(docs, '..');
const work = mkdtempSync(join(tmpdir(), 'golabex-report-'));

const readDoc = (name) => readFileSync(join(docs, name), 'utf8').replaceAll('\r\n', '\n');

const run = promisify(execFile);
const docker = (args) => run('docker', ['run', '--rm', '--network', 'none', '-v', `${work}:/data`, '-w', '/data', ...args]);

function entityFigure(source, { direction, entities }) {
  const relations = [...source.matchAll(/^ +(\w+) \S+ (\w+) : .*$/gm)];
  const blocks = [...source.matchAll(/^ +(\w+) \{\n[\s\S]*?^ +\}$/gm)];
  return [
    'erDiagram',
    `    direction ${direction}`,
    ...relations.filter(([, left, right]) => entities.includes(left) && entities.includes(right)).map(([line]) => line),
    ...blocks.filter(([, name]) => entities.includes(name)).map(([block]) => block.replace(/ +"[^"\n]*"$/gm, '')),
  ].join('\n');
}

async function renderDiagrams() {
  const sources = {};
  for (const [file, names] of Object.entries(DIAGRAMS)) {
    const blocks = [...readDoc(file).matchAll(/```mermaid\n([\s\S]*?)```/g)].map(([, block]) => block);
    if (blocks.length !== names.length) throw new Error(`${file}: expected ${names.length} diagrams, found ${blocks.length}`);
    names.forEach((name, index) => (sources[name] = blocks[index]));
  }
  for (const [name, figure] of Object.entries(ENTITY_FIGURES)) {
    sources[name] = entityFigure(sources['model-danych'], figure);
  }
  delete sources['model-danych'];
  for (const [name, settings] of Object.entries(COMPACT)) sources[name] = `%%{init: ${settings}}%%\n${sources[name]}`;

  for (const [name, source] of Object.entries(sources)) writeFileSync(join(work, `${name}.mmd`), source);
  copyFileSync(join(import.meta.dirname, 'mermaid.json'), join(work, 'mermaid.json'));
  copyFileSync(join(docs, 'diagrams', 'przypadki-uzycia.puml'), join(work, 'przypadki-uzycia.puml'));

  const names = Object.keys(sources);
  const mmdc = '/home/mermaidcli/node_modules/.bin/mmdc -p /puppeteer-config.json -c mermaid.json -w 1600 -s 2 -b white';
  await Promise.all([
    docker(['--entrypoint', 'sh', IMAGES.mermaid, '-c', `printf '%s\\n' ${names.join(' ')} | xargs -P 3 -I{} ${mmdc} -i {}.mmd -o {}.png`]),
    docker([IMAGES.plantuml, '-tpng', '-charset', 'UTF-8', '-Sdpi=200', '/data/przypadki-uzycia.puml']),
  ]);
  for (const name of [...names, 'przypadki-uzycia']) {
    copyFileSync(join(work, `${name}.png`), join(docs, 'diagrams', `${name}.png`));
  }
}

function checkFragments(report, commit) {
  const pattern = /\]\(\.\.\/([^)#]+)#L(\d+)-L(\d+)\)[^\n]*\n\n```\w*\n([\s\S]*?)\n```/g;
  let count = 0;
  for (const [, path, first, last, shown] of report.matchAll(pattern)) {
    const lines = execFileSync('git', ['show', `${commit}:${path}`], { cwd: repo, encoding: 'utf8' })
      .replaceAll('\r\n', '\n')
      .split('\n')
      .slice(first - 1, last);
    const indent = Math.min(...lines.filter((line) => line.trim()).map((line) => line.search(/\S/)));
    if (lines.map((line) => line.slice(indent)).join('\n') !== shown) {
      throw new Error(`${path}#L${first}-L${last}: the fragment differs from the code in ${commit}`);
    }
    count += 1;
  }
  const captions = report.match(/^\*\*Kod \d+\./gm)?.length ?? 0;
  if (count !== captions) throw new Error(`${captions} code captions, but only ${count} fragments could be checked`);
  console.log(`${count} code fragments match ${commit}`);
}

function checkLinks(report, commit) {
  for (const [, path, first, last] of report.matchAll(/\]\(\.\.\/([^)#]+)(?:#L(\d+)(?:-L(\d+))?)?\)/g)) {
    const type = execFileSync('git', ['cat-file', '-t', `${commit}:${path.replace(/\/$/, '')}`], { cwd: repo, encoding: 'utf8' }).trim();
    if (!first) continue;
    if (type !== 'blob') throw new Error(`${path}: line anchor on a directory`);
    const length = execFileSync('git', ['show', `${commit}:${path}`], { cwd: repo, encoding: 'utf8' }).split('\n').length;
    if (Number(last ?? first) > length) throw new Error(`${path}: line ${last ?? first} does not exist in ${commit}`);
  }
  for (const [, path] of report.matchAll(/\]\((?!\.\.|https?:|#)([^)#]+)(?:#[^)]*)?\)/g)) {
    if (!existsSync(join(docs, path))) throw new Error(`docs/${path} does not exist`);
  }
}

async function convert(pages) {
  writeFileSync(join(work, 'pages.txt'), pages.join('\n'));
  await docker([
    IMAGES.pandoc,
    'raport.md',
    '--from=markdown-yaml_metadata_block+autolink_bare_uris-smart',
    '--to=docx',
    '--reference-doc=reference.docx',
    '--lua-filter=filter.lua',
    '--syntax-highlighting=pygments',
    '--metadata=lang:pl',
    '--output=pandoc.docx',
  ]);
  await docker([
    IMAGES.office,
    'sh',
    '-c',
    `cp pandoc.docx raport.docx && unzip -qo raport.docx word/document.xml && sed -i '${KEEP_ROWS}' word/document.xml && zip -q raport.docx word/document.xml && { zip -dq raport.docx '*/' || true; } && soffice --headless --convert-to pdf raport.docx > /dev/null && pdftohtml -xml -i -stdout raport.pdf > outline.xml`,
  ]);
  const outline = readFileSync(join(work, 'outline.xml'), 'utf8').split('<outline>').slice(1).join('');
  return [...outline.matchAll(/<item page="(\d+)">/g)].map(([, page]) => page);
}

try {
  const report = readDoc('raport.md');
  const commit = report.match(/github\.com\/JudiJudi6\/golabex\/tree\/([0-9a-f]{40})/)?.[1];
  if (!commit) throw new Error('raport.md does not name the described commit');
  checkFragments(report, commit);

  await Promise.all([
    run('docker', ['build', '-q', '-t', IMAGES.office, import.meta.dirname]),
    process.argv.includes('--skip-diagrams') || renderDiagrams(),
  ]);
  checkLinks(report, commit);

  mkdirSync(join(work, 'diagrams'), { recursive: true });
  cpSync(join(docs, 'diagrams'), join(work, 'diagrams'), { recursive: true });
  writeFileSync(join(work, 'raport.md'), report);
  writeFileSync(join(work, 'commit.txt'), commit);
  for (const file of ['filter.lua', 'reference.docx']) copyFileSync(join(import.meta.dirname, file), join(work, file));

  const pages = await convert(await convert([]));
  copyFileSync(join(work, 'raport.docx'), join(docs, 'raport.docx'));
  if (process.env.REPORT_PDF) copyFileSync(join(work, 'raport.pdf'), process.env.REPORT_PDF);
  console.log(`docs/raport.docx, ${pages.length} headings, last one on page ${pages.at(-1)}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
