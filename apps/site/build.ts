/**
 * Writes the public site: start page, guide, studio, and the files other sites embed.
 *
 *   pnpm build && pnpm --filter studio build && pnpm --filter site build
 *
 * The site uses Grooveframe the way any other site does: the stand-alone files and configurations as JSON. Tables of
 * settings, sizes and animations are written from the packages themselves.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import {
  ANIMATION_NAMES,
  animationLabel,
  configJsonSchema,
  createAnimation,
  type GrooveframeInput,
} from '@grooveframe/core';
import { PRESETS } from '@grooveframe/presets';
import { Marked, type Token } from 'marked';
import { createHighlighter } from 'shiki';
import { GALLERY, WIDE } from './gallery.ts';
import { GUIDE, type Page, SITE } from './site.ts';
import { FACES, faceSizes } from './sizes.ts';

const here = import.meta.dirname;
const root = resolve(here, '../..');
const out = join(here, 'dist');
const write = (path: string, text: string) => {
  const file = join(out, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
};
const copy = (from: string, to: string) => {
  if (!existsSync(from)) throw new Error(`Missing: ${from}. Build the packages and the studio first.`);
  cpSync(from, join(out, to), { recursive: true, filter: (path) => !path.endsWith('.map') });
};
const quoted = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

const LANGUAGES = [
  'html',
  'js',
  'ts',
  'tsx',
  'json',
  'vue',
  'svelte',
  'astro',
  'shell',
  'css',
  'liquid',
  'php',
  'http',
  'yaml',
];
const highlighter = await createHighlighter({ themes: ['github-light'], langs: LANGUAGES });
const code = (text: string, lang = '') =>
  `<div class="code">${highlighter.codeToHtml(text, {
    lang: LANGUAGES.includes(lang) ? lang : 'text',
    theme: 'github-light',
    // Its orange is too pale to read on white.
    colorReplacements: { '#e36209': '#b34700' },
  })}</div>`;

/* Tables from the packages. */

const table = (head: readonly string[], rows: readonly (readonly string[])[]) =>
  `<div class="table" tabindex="0" role="region" aria-label="${quoted(head.join(', '))}"><table><thead><tr>${head
    .map((cell) => (cell ? `<th scope="col">${cell}</th>` : '<td></td>'))
    .join('')}</tr></thead><tbody>${rows
    .map(
      (row) =>
        `<tr>${row.map((cell, i) => (i ? `<td>${cell}</td>` : `<th scope="row">${cell}</th>`)).join('')}</tr>`,
    )
    .join('')}</tbody></table></div>`;

interface Node {
  readonly type?: string;
  readonly description?: string;
  readonly default?: unknown;
  readonly enum?: readonly unknown[];
  readonly minimum?: number;
  readonly maximum?: number;
  readonly maxItems?: number;
  readonly properties?: Readonly<Record<string, Node>>;
  readonly items?: Node;
  readonly anyOf?: readonly Node[];
}
const allowed = (node: Node): string => {
  if (node.enum) return node.enum.map((each) => `<code>${quoted(String(each))}</code>`).join(' ');
  if (node.type === 'number') return `${node.minimum} to ${node.maximum}`;
  if (node.type === 'boolean') return '<code>true</code> <code>false</code>';
  if (node.type === 'array') return `list, up to ${node.maxItems}`;
  return node.type === 'string' && /^#/.test(String(node.default ?? '')) ? 'colour' : 'text';
};
/** One section for each group of settings, lists and optional parts included. */
function settings(): string {
  const sections: string[] = [];
  const visit = (path: string, node: Node, level: number) => {
    const rows: string[][] = [];
    const inner: [string, Node][] = [];
    for (const [key, given] of Object.entries(node.properties ?? {})) {
      const optional = given.anyOf !== undefined;
      const each = given.anyOf?.[0] ?? given;
      const at = path ? `${path}.${key}` : key;
      const group = each.properties ? each : each.items?.properties ? each.items : undefined;
      if (group) {
        inner.push([
          each.items ? `${at}[]` : at,
          { ...group, description: each.description ?? group.description ?? '' },
        ]);
        continue;
      }
      const standard = optional
        ? 'not set'
        : each.default === '' || each.default === undefined
          ? 'empty'
          : `<code>${quoted(String(each.default))}</code>`;
      rows.push([`<code>${key}</code>`, allowed(each), standard, quoted(each.description ?? '')]);
    }
    // All printed faces take the same settings; they are explained once.
    const faces = /(^|\.)artwork$/.test(path);
    const id = path.replace(/[[\].]+/g, '-').replace(/-$/, '');
    if (path) sections.push(`<h${level} id="${id}"><code>${path}</code></h${level}>`);
    if (path && node.description) sections.push(`<p>${quoted(node.description)}.</p>`);
    if (faces) {
      const names = inner.map(([at]) => `<code>${at.split('.').at(-1)}</code>`).join(' ');
      sections.push(`<p>Faces: ${names}.</p>`);
      if (path === 'artwork') visit('artwork.<face>', (inner[0] as [string, Node])[1], 3);
      else
        sections.push('<p>Each takes the settings of <a href="#artwork-face">artwork.&lt;face&gt;</a>.</p>');
      return;
    }
    if (rows.length) sections.push(table(['Setting', 'Values', 'Default', 'Meaning'], rows));
    for (const [at, group] of inner) visit(at, group, Math.min(level + (path ? 1 : 0), 4));
  };
  visit('', configJsonSchema() as Node, 2);
  return sections
    .join('\n')
    .replace(/id="artwork-<face>"/, 'id="artwork-face"')
    .replaceAll('<code>artwork.<face></code>', '<code>artwork.&lt;face&gt;</code>');
}

/** Size of every printed face in millimetres, measured on the geometry that is drawn. */
function sizes(): string {
  const all = ([12, 10, 7] as const).map(faceSizes);
  return table(
    ['Face', 'Name', '12 inch, mm', '10 inch, mm', '7 inch, mm'],
    FACES.map(({ slot, about }, i) => [
      about,
      `<code>${slot}</code>`,
      // On one line each, however narrow the page.
      ...all.map((each) => (each[i] as string).replaceAll(' ', '\u00a0')),
    ]),
  );
}

/** The printed faces of a twelve-inch as they lie side by side, with their names. Drawn to scale, but for the spine. */
function faces(): string {
  const all = faceSizes(12);
  const size = (about: string) => all[FACES.findIndex((face) => face.about === about)] ?? '';
  const sheet = (x: number, y: number, name: string, about: string, words = about) =>
    `<rect x="${x}" y="${y}" width="158" height="156"/><text x="${x + 79}" y="${y + 74}">${name}</text><text class="size" x="${x + 79}" y="${y + 94}">${words}, ${size(about)}</text>`;
  const disc = (x: number, y: number, r: number, name: string, about: string) =>
    `<circle cx="${x}" cy="${y}" r="${r}"/><circle cx="${x}" cy="${y}" r="2"/><text x="${x}" y="${y + r + 18}">${name}</text><text class="size" x="${x}" y="${y + r + 35}">${size(about)}</text>`;
  const spine = 'Spine, read from the side with the front to the right';
  return `<svg class="faces" viewBox="0 0 700 420" role="img" aria-label="The printed faces: back, spine and front side by side; the two inside panels of a gatefold; the inner sleeve; label and picture disc">
${sheet(1, 1, 'back', 'Back')}<rect x="159" y="1" width="8" height="156"/>${sheet(167, 1, 'front', 'Front')}
<text x="163" y="178">spine</text><text class="size" x="163" y="195">${size(spine)}</text>
${sheet(370, 1, 'insideLeft', 'Gatefold, inside left', 'Gatefold')}${sheet(528, 1, 'insideRight', 'Gatefold, inside right', 'Gatefold')}
${sheet(1, 222, 'innerFront', 'Inner sleeve, front', 'Inner sleeve')}${sheet(171, 222, 'innerBack', 'Inner sleeve, back', 'Inner sleeve')}
${disc(410, 300, 25, 'labelA, labelB', 'Label, side A')}${disc(588, 300, 75, 'discA, discB', 'Picture disc, side A')}
</svg>`;
}

/** A row of pictures with the name of the setting below each. Those that have not been drawn are left out. */
function gallery(group: string): string {
  const examples = GALLERY[group as keyof typeof GALLERY];
  if (!examples) throw new Error(`There is no gallery "${group}"`);
  const drawn = examples.filter(({ name }) => existsSync(join(here, `pictures/guide/${name}.webp`)));
  if (drawn.length < examples.length)
    console.warn(`${group}: ${examples.length - drawn.length} pictures missing`);
  if (!drawn.length) return '';
  return `<ul class="gallery">${drawn
    .map(
      ({ name, about }) =>
        `<li><img src="../pictures/guide/${name}.webp" alt="${quoted(about)}" width="320" height="320" loading="lazy"><code>${name}</code></li>`,
    )
    .join('')}</ul>`;
}

const animations = () =>
  table(
    ['Name', 'What moves', 'Seconds', 'Loops'],
    ANIMATION_NAMES.map((name) => {
      const { duration, loop } = createAnimation(name, { packaging: { type: 'gatefold' } });
      return [`<code>${name}</code>`, quoted(animationLabel(name)), String(duration), loop ? 'yes' : 'no'];
    }),
  );
const presets = () =>
  table(
    ['Name', 'Title', 'Shows'],
    PRESETS.map(({ id, title, about }) => [`<code>${id}</code>`, quoted(title), quoted(about)]),
  );
const file = (name: string) =>
  `${SITE.repository}/releases/download/v${SITE.version}/grooveframe-${name}-${SITE.version}.tgz`;
/** How to install some packages, by name or from the files of the release. */
const install = (names: string) => {
  const wanted = names.split(' ');
  if (SITE.npm) return code(`npm install ${wanted.map((name) => `@grooveframe/${name}`).join(' ')}`, 'shell');
  const all = ['core', 'renderer', ...wanted].filter((name, i, list) => list.indexOf(name) === i);
  return `${code(`npm install \\\n  ${all.map(file).join(' \\\n  ')}`, 'shell')}<p class="note">These are the files of release ${SITE.version}. The packages are not on the npm registry yet, but they carry the names used below.</p>
<details><summary>With pnpm</summary><p>pnpm does not let one package bring in another by its address. Download the ${all.length} files above into a folder <code>vendor</code> of your project and name them in <code>pnpm-workspace.yaml</code>:</p>
${code(`overrides:\n${all.map((name) => `  '@grooveframe/${name}': file:vendor/grooveframe-${name}-${SITE.version}.tgz`).join('\n')}`, 'yaml')}
${code(`pnpm add ${wanted.map((name) => `@grooveframe/${name}`).join(' ')}`, 'shell')}</details>`;
};

/* Pages. */

const layout = (page: { path: string; title: string; about: string; body: string; kind: string }) => {
  const up = '../'.repeat(page.path.split('/').length - 1) || './';
  const link = (to: string, text: string, current: boolean) =>
    `<a href="${up}${to}"${current ? ' aria-current="page"' : ''}>${text}</a>`;
  const title = page.kind === 'home' ? page.title : `${page.title} · Grooveframe`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${quoted(title)}</title>
<meta name="description" content="${quoted(page.about)}">
<link rel="canonical" href="${SITE.url}${page.path.replace(/index\.html$/, '')}">
<meta property="og:title" content="${quoted(title)}">
<meta property="og:description" content="${quoted(page.about)}">
<meta property="og:image" content="${SITE.url}pictures/${existsSync(join(here, 'pictures/share.jpg')) ? 'share.jpg' : 'splatter.webp'}">
<meta property="og:image:alt" content="A splattered record half out of its sleeve">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${up}icon.svg" type="image/svg+xml">
<link rel="preload" href="${up}font.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${up}site.css">
<script type="module" src="${up}v1/grooveframe.js"></script>
<script type="module" src="${up}site.js"></script>
</head>
<body class="${page.kind}">
<a class="skip" href="#content">Skip to the content</a>
<header class="top">
${link('index.html', `<img src="${up}icon.svg" alt="" width="28" height="28">Grooveframe`, page.kind === 'home').replace('<a ', '<a class="name" ')}
<nav aria-label="Site">
${link('studio/', 'Studio', false)}
${link('guide/start.html', 'Guide', page.kind === 'guide')}
<a href="${SITE.repository}">Source</a>
</nav>
</header>
${page.body}
<footer>
<p>Grooveframe ${SITE.version}, under the MIT licence. Every cover shown here is original work for a release that does not exist.</p>
<p>${link('guide/releases.html', 'Releases and licences', false)}</p>
</footer>
</body>
</html>
`;
};

const slug = (html: string) =>
  html
    .replace(/<[^>]+>/g, '')
    .toLowerCase()
    .replace(/&[a-z]+;/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const marked = new Marked({
  renderer: {
    heading({ tokens, depth }) {
      const text = this.parser.parseInline(tokens);
      return `<h${depth} id="${slug(text)}">${text}</h${depth}>\n`;
    },
    code: ({ text, lang }) => code(text, lang),
    table({ header, rows }) {
      const cells = (row: readonly { tokens: Token[] }[]) =>
        row.map((cell) => this.parser.parseInline(cell.tokens));
      return table(cells(header), rows.map(cells));
    },
  },
});
const BLOCKS: Readonly<Record<string, (rest: string) => string>> = {
  settings,
  sizes,
  faces,
  gallery,
  animations,
  presets,
  install,
};

function guidePage(page: Page): string {
  const text = readFileSync(join(here, 'content', `${page.file}.md`), 'utf8')
    .replaceAll('{site}', SITE.url)
    .replaceAll('{repository}', SITE.repository)
    .replaceAll('{version}', SITE.version);
  // A line such as "::sizes" stands for a table written from the code.
  const blocks = text
    .split(/^(::.+)$/m)
    .map((part) => {
      const [, name = '', rest = ''] = /^::(\w+) ?(.*)$/.exec(part) ?? [];
      if (!name) return marked.parse(part, { async: false });
      const block = BLOCKS[name];
      if (!block) throw new Error(`${page.file}: there is no block "${name}"`);
      return block(rest);
    })
    .join('\n');
  // A table that can be scrolled is a landmark, and landmarks of one page need names of their own.
  let heading = page.title;
  const names = new Map<string, number>();
  const body = blocks.replace(
    /<h[23][^>]*>(.*?)<\/h[23]>|(<div class="table"[^>]* aria-label=")[^"]*/g,
    (all, title?: string, start?: string) => {
      if (title !== undefined) heading = title.replace(/<[^>]+>/g, '');
      if (!start) return all;
      const count = (names.get(heading) ?? 0) + 1;
      names.set(heading, count);
      return `${start}${heading}${count > 1 ? `, table ${count}` : ''}`;
    },
  );
  const order = GUIDE.flatMap(({ pages }) => pages);
  const next = order[order.findIndex(({ file }) => file === page.file) + 1];
  const headings = [...body.matchAll(/<h2 id="([^"]+)">(.*?)<\/h2>/g)].map(
    ([, id, name]) => `<li><a href="#${id}">${name}</a></li>`,
  );
  const chapters = GUIDE.map(
    ({ title, pages }) =>
      `<h2>${title}</h2><ul>${pages
        .map(
          ({ file, title }) =>
            `<li><a href="${file}.html"${file === page.file ? ' aria-current="page"' : ''}>${title}</a></li>`,
        )
        .join('')}</ul>`,
  ).join('\n');
  // Beside the text where there is room, folded up above it where there is not. One of the two is always hidden.
  return `<div class="manual">
<nav class="chapters" aria-label="Guide">
${chapters}
</nav>
<details class="fold"><summary>All pages of the guide</summary><nav class="chapters" aria-label="Guide">
${chapters}
</nav></details>
<main id="content" class="text">
<h1>${page.title}</h1>
<p class="lead">${page.about}.</p>
${headings.length > 3 ? `<nav class="contents" aria-label="On this page"><ul>${headings.join('')}</ul></nav>` : ''}
${body}
${next ? `<p class="next"><a href="${next.file}.html">Next: ${next.title}</a></p>` : ''}
</main>
</div>`;
}

/** What the start page says beside each scene. */
const WORDS: Readonly<Record<string, readonly [string, string]>> = {
  splatter: ['', ''],
  sealed: [
    'Still sealed',
    'The film pulls tight across the cover, gathers in the corners and is welded along one side. The folds catch the light; your artwork stays readable.',
  ],
  grooves: [
    'Black, and never just black',
    'Every groove follows the music it would carry: loud passages scatter the light, and the quiet bands between songs shine.',
  ],
  gatefold: [
    'Opened out',
    'One picture runs across both panels and the fold. The records in the pockets are transparent red.',
  ],
  uncoated: [
    'Marbled by the press',
    'Three colours, marbled differently on every copy, beside a board without varnish.',
  ],
  foil: [
    'Stamped in foil',
    'Gold lines pressed into a soft-touch sleeve light up as it turns. The record is as clear as glass.',
  ],
  linen: [
    'Lines of force',
    'Hairlines on linen board, and one broad swirl of two colours. In the studio you can come close enough to see the weave.',
  ],
  single: ['Seven inches', 'A small sleeve, and the large hole of a jukebox single.'],
  box: [
    'Three in a box',
    'Paper wrapped around thick board, with the lid beside it and three heavy records inside.',
  ],
  'picture-disc': [
    'The picture is the record',
    'Artwork pressed between two clear layers, with the grooves running over it.',
  ],
};
/** Scenes that get a band of the start page to themselves, and those that share a shelf below them. */
const LARGE = ['sealed', 'grooves', 'gatefold', 'foil', 'box'];
const SHELF = ['picture-disc', 'single', 'uncoated', 'linen'];

/** Whether text on a colour has to be white to be read. */
function isDark(color: string): boolean {
  const linear = [1, 3, 5]
    .map((i) => Number.parseInt(color.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2] < 0.18;
}

/** The scene of a preset for the start page: see-through, so that it stands on the page itself. */
const standing = ({ config }: { config: GrooveframeInput }): GrooveframeInput => ({
  ...config,
  background: { ...config.background, transparent: true },
});
const withFolder = (value: unknown, folder: string, key = ''): unknown => {
  if (typeof value === 'string')
    return value && ['src', 'foil', 'emboss', 'spotGloss'].includes(key) ? folder + value : value;
  if (Array.isArray(value)) return value.map((each) => withFolder(each, folder));
  if (typeof value === 'object' && value !== null)
    return Object.fromEntries(
      Object.entries(value).map(([name, each]) => [name, withFolder(each, folder, name)]),
    );
  return value;
};

function home(): string {
  const of = (id: string) => {
    const preset = PRESETS.find((each) => each.id === id);
    if (!preset) throw new Error(`There is no scene "${id}"`);
    return preset;
  };
  const known = ['splatter', ...LARGE, ...SHELF];
  const forgotten = PRESETS.filter(({ id }) => !known.includes(id)).map(({ id }) => id);
  if (forgotten.length) throw new Error(`Not on the start page: ${forgotten.join(', ')}`);

  const record = (id: string, first = false) => {
    // Two scenes fill the width of a large window. A square picture would end in the middle of it.
    const wide =
      WIDE.includes(id) && existsSync(join(here, `pictures/${id}-wide.webp`))
        ? `<source media="(min-width: 861px)" srcset="pictures/${id}-wide.webp" width="2000" height="1100">`
        : '';
    const picture = `<img src="pictures/${id}.webp" alt="" width="1200" height="1200"${first ? '' : ' loading="lazy"'}>`;
    return `<groove-frame src="scenes/${id}.json" alt="${quoted(of(id).about)}"${first ? ' loading="eager"' : ''}>${wide ? `<picture>${wide}${picture}</picture>` : picture}</groove-frame>`;
  };
  const place = (id: string, more = '') => {
    const color = of(id).config.background?.color ?? '#c9c9c6';
    return `id="${id}" class="${more}${isDark(color) ? ' dark' : ''}" style="--backdrop:${color}"`;
  };
  const words = (id: string, level: 2 | 3) => {
    const [name, text] = WORDS[id] ?? [of(id).title, of(id).about];
    return `<h${level}>${name}</h${level}><p>${text}</p>
<p><a href="studio/?scene=${id}">Open it in the studio<span class="hidden">: ${name}</span></a></p>`;
  };
  const band = (id: string) => `<section ${place(id, 'scene')}>
<div class="words">${words(id, 2)}
<details><summary>Its configuration<span class="hidden">: ${WORDS[id]?.[0]}</span></summary>${code(JSON.stringify(of(id).config, null, 2), 'json')}</details></div>
${record(id)}
</section>`;
  const thumbnails = [...LARGE, ...SHELF].map(
    (id) =>
      `<li><a href="#${id}"><img src="thumbnails/${id}.webp" alt="${quoted(of(id).title)}" width="56" height="56"></a></li>`,
  );
  return `<main id="content">
<section ${place('splatter', 'scene first')}>
<div class="words"><h1>Put the record itself on your page</h1>
<p>Interactive 3D vinyl records for your website. Add your cover, choose the pressing and the packaging, and paste the code. Free and open source.</p>
<p class="actions"><a class="button" href="studio/">Make your record</a> <a href="guide/start.html">Read the guide</a></p></div>
${record('splatter', true)}
<nav class="crate" aria-label="Records on this page"><ul>${thumbnails.join('')}</ul></nav>
</section>
<section class="use">
<div><h2>Two tags, no build step</h2>
<p>This works in any page as it stands. Then put your own cover in its place. The files come from this site; you can host them yourself just as well.</p>
<ul class="ways">
<li><a href="guide/cms.html">WordPress, WooCommerce, Shopify</a></li>
<li><a href="guide/frameworks.html">React, Vue, Svelte, Astro</a></li>
<li><a href="guide/iframe.html">Iframe for site builders</a></li>
<li><a href="guide/export.html">Pictures and films to download</a></li>
</ul></div>
${code(
  `<script type="module"
  src="${SITE.url}v1/grooveframe.js">
</script>

<groove-frame
  front="${SITE.url}artwork/signal/front.svg"
  vinyl="#c93a22"
  camera="record-out"
  alt="Signal Garden, on red vinyl">
</groove-frame>`,
  'html',
)}
</section>
${LARGE.map(band).join('\n')}
<section class="shelf" aria-labelledby="shelf"><h2 id="shelf">Also in the crate</h2><ul>
${SHELF.map((id) => `<li ${place(id)}>${record(id)}<div>${words(id, 3)}</div></li>`).join('\n')}
</ul></section>
</main>`;
}

rmSync(out, { recursive: true, force: true });
write(
  'index.html',
  layout({
    path: 'index.html',
    title: 'Grooveframe: vinyl records for the web',
    about:
      'Realistic vinyl records and their packaging, live in the browser: a studio, an element for any page, and packages for developers.',
    body: home(),
    kind: 'home',
  }),
);
for (const page of GUIDE.flatMap(({ pages }) => pages))
  write(
    `guide/${page.file}.html`,
    layout({
      path: `guide/${page.file}.html`,
      title: page.title,
      about: page.about,
      body: guidePage(page),
      kind: 'guide',
    }),
  );
write(
  'guide/index.html',
  `<!doctype html><meta charset="utf-8"><title>Guide</title><link rel="canonical" href="start.html"><meta http-equiv="refresh" content="0;url=start.html"><a href="start.html">Guide</a>`,
);
for (const preset of PRESETS) {
  write(`scenes/${preset.id}.json`, JSON.stringify(withFolder(standing(preset), '../artwork/')));
}
write('v1/schema.json', `${JSON.stringify(configJsonSchema(), null, 2)}\n`);
write('.nojekyll', '');
const font = createRequire(import.meta.url).resolve('@fontsource-variable/schibsted-grotesk');
copy(join(dirname(font), 'files/schibsted-grotesk-latin-wght-normal.woff2'), 'font.woff2');
for (const name of ['site.css', 'site.js', 'icon.svg']) copy(join(here, name), name);
for (const folder of ['v1', `v${SITE.version}`]) copy(join(root, 'packages/viewer/standalone'), folder);
copy(join(root, 'packages/presets/artwork'), 'artwork');
copy(join(root, 'apps/studio/public/presets'), 'thumbnails');
// Large pictures for the time before the live ones, made by `tools/preset-pictures.ts`; the small ones stand in for them.
copy(join(root, 'apps/studio/public/presets'), 'pictures');
if (existsSync(join(here, 'pictures'))) copy(join(here, 'pictures'), 'pictures');
copy(join(root, 'apps/studio/dist'), 'studio');
console.log(`Site written to ${out}`);
