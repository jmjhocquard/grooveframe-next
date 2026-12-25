/**
 * Demo artwork for eight invented releases, drawn from scratch in code. Artists, titles and codes are made up. Every
 * motif is generated from a seed, so the files can be made again exactly: `node tools/artwork/build.ts`.
 */
import {
  barcode,
  circle,
  createRandom,
  curve,
  type FontName,
  fitText,
  lines,
  path,
  polygon,
  polyline,
  rect,
  round,
  sheet,
  text,
} from './draw.ts';

type Point = readonly [number, number];
export type Drawings = Readonly<Record<string, string>>;
type Track = readonly [title: string, time: string];

const IMPRINT = 'Grooveframe Editions';
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** A spine: 1000 wide and as high as its share of the sleeve. It reads from top to bottom once it stands. */
function spine(
  title: string,
  artist: string,
  code: string,
  face: FontName,
  { ground, ink, depth = 3, height = 312 }: { ground: string; ink: string; depth?: number; height?: number },
): string {
  const h = (1000 * depth) / height;
  const size = h * 0.62;
  const y = h * 0.72;
  return sheet(
    rect(0, 0, 1000, h, ground) +
      text(face, artist, 34, y, size, { fill: ink, spacing: 0.04 }) +
      text(face, title, 500, y, size, { fill: ink, align: 'center', spacing: 0.04 }) +
      text('mono', code, 966, y, size * 0.86, { fill: ink, align: 'right' }),
    { title: `${title}, spine`, height: h },
  );
}

/** Numbered tracks with their lengths, set in one column. */
function trackList(
  tracks: readonly Track[],
  x: number,
  y: number,
  width: number,
  face: FontName,
  size: number,
  ink: string,
  first = 1,
  leading = 1.62,
): string {
  return tracks
    .map(([title, time], i) => {
      const at = y + i * size * leading;
      return (
        text(face, String(first + i), x, at, size, { fill: ink, opacity: 0.6 }) +
        // A long title is set a little smaller rather than run into its length.
        text(face, title, x + size * 1.7, at, Math.min(size, fitText(face, title, width - size * 4.3)), {
          fill: ink,
        }) +
        text(face, time, x + width, at, size, { fill: ink, align: 'right', opacity: 0.6 })
      );
    })
    .join('');
}

interface Label {
  readonly title: string;
  readonly artist: string;
  readonly code: string;
  readonly side: string;
  readonly speed: string;
  readonly tracks: readonly Track[];
  readonly head: FontName;
  readonly body: FontName;
  readonly ink: string;
  readonly ground: string;
  /** Room left free around the middle, for the hole. */
  readonly hole?: number;
  readonly small?: boolean;
}

/** A record label, 1000 across. Text stays inside the circle and clear of the hole. */
function label(l: Label): string {
  const hole = l.hole ?? 70;
  const top = 500 - hole;
  const size = Math.min(fitText(l.head, l.title, l.small ? 430 : 620), l.small ? 66 : 92);
  const body = l.small ? 25 : 27;
  const side = l.small ? 170 : 128;
  return sheet(
    l.ground +
      text(l.head, l.title, 500, top - (l.small ? 60 : 105), size, { fill: l.ink, align: 'center' }) +
      text(l.body, l.artist, 500, top - (l.small ? 18 : 52), l.small ? 30 : 36, {
        fill: l.ink,
        align: 'center',
      }) +
      text(l.body, `Side ${l.side}`, side, 492, 30, { fill: l.ink, align: 'center' }) +
      text(l.body, l.speed, side, 530, 22, { fill: l.ink, align: 'center', opacity: 0.75 }) +
      text(l.body, l.code, 1000 - side, 492, 30, { fill: l.ink, align: 'center' }) +
      text(l.body, 'Stereo', 1000 - side, 530, 22, { fill: l.ink, align: 'center', opacity: 0.75 }) +
      l.tracks
        .map(([title, time], i) =>
          text(l.body, `${title}   ${time}`, 500, 500 + hole + 62 + i * body * 1.42, body, {
            fill: l.ink,
            align: 'center',
          }),
        )
        .join('') +
      text(l.body, `${IMPRINT}. An invented record.`, 500, l.small ? 930 : 893, 15, {
        fill: l.ink,
        align: 'center',
        opacity: 0.75,
      }),
    { title: `${l.title}, label side ${l.side}` },
  );
}

const radial = (
  id: string,
  x: number,
  y: number,
  r: number,
  stops: readonly (readonly [number, string, number?])[],
) =>
  `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${x}" cy="${y}" r="${r}">${stopList(stops)}</radialGradient>`;
const linear = (
  id: string,
  [x1, y1]: Point,
  [x2, y2]: Point,
  stops: readonly (readonly [number, string, number?])[],
) =>
  `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stopList(stops)}</linearGradient>`;
const stopList = (stops: readonly (readonly [number, string, number?])[]) =>
  stops
    .map(
      ([at, color, opacity = 1]) => `<stop offset="${at}" stop-color="${color}" stop-opacity="${opacity}"/>`,
    )
    .join('');

// ---------------------------------------------------------------------------------------------------------------------

/** Low Tide Orchestra: a total eclipse with the threads of its corona. */
export function shade(): Drawings {
  const [ink, night] = ['#efe5d3', '#0a0b0f'];
  const corona = (x: number, y: number, r: number, count: number) => {
    const random = createRandom('corona');
    let threads = '';
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + random.normal() * 0.02;
      // Longest along one axis, as in photographs of a quiet sun.
      const reach = r * (1.12 + (0.25 + 0.75 * Math.cos(angle - 0.5) ** 2) * random.range(0.15, 1.05));
      const bend = random.normal() * 0.09;
      const wide = random.range(0.004, 0.016);
      const at = (a: number, d: number): Point => [x + Math.cos(a) * d, y + Math.sin(a) * d];
      const [a, b, tip] = [at(angle - wide, r), at(angle + wide, r), at(angle + bend, reach)];
      const [c, d] = [
        at(angle - wide * 0.4 + bend * 0.3, (r + reach) / 2),
        at(angle + wide * 0.4 + bend * 0.3, (r + reach) / 2),
      ];
      threads += `M${a.map(round).join(' ')}Q${c.map(round).join(' ')} ${tip.map(round).join(' ')}Q${d.map(round).join(' ')} ${b.map(round).join(' ')}Z`;
    }
    return threads;
  };
  const sun = (x: number, y: number, r: number) => ({
    defs:
      radial('glow', x, y, r * 2.9, [
        [0, '#ffe2b0'],
        [0.345, '#ffd9a0'],
        [0.375, '#e88b47'],
        [0.46, '#a3452c', 0.85],
        [0.64, '#4a2130', 0.6],
        [1, night, 0],
      ]) +
      radial('thread', x, y, r * 2.2, [
        [0.45, '#fff0d2', 0.75],
        [0.62, '#f0a868', 0.35],
        [1, '#a3452c', 0],
      ]) +
      radial('bead', x + r * 0.72, y - r * 0.7, r * 0.34, [
        [0, '#fff6e0', 0.95],
        [0.2, '#ffe3b4', 0.5],
        [1, '#ffcf8f', 0],
      ]) +
      radial('moon', x, y, r, [
        [0, '#07070a'],
        [0.93, '#08080b'],
        [1, '#1a1012'],
      ]),
    body:
      circle(x, y, r * 2.9, 'url(#glow)') +
      path(corona(x, y, r, 420), 'url(#thread)') +
      circle(x, y, r * 1.006, '#fff1d6') +
      circle(x, y, r * 0.996, 'url(#moon)') +
      // The last bead of sunlight before totality.
      circle(x + r * 0.72, y - r * 0.7, r * 0.045, '#fffaf0') +
      circle(x + r * 0.72, y - r * 0.7, r * 0.34, 'url(#bead)'),
  });
  const front = sun(560, 420, 222);
  const small = sun(500, 500, 78);
  const phases = Array.from({ length: 9 }, (_, i) => {
    const x = 116 + i * 96;
    const shift = (i - 4) * 17;
    return circle(x, 180, 34, '#f0b06c') + circle(x + shift, 180 - shift * 0.18, i === 4 ? 32.6 : 34, night);
  }).join('');
  const common = { title: 'Ninety Minutes of Shade', artist: 'Low Tide Orchestra', code: 'GF 001' };
  // The sticker for the film: the same phases, small, over what the shop wants people to read.
  const [amber, black] = ['#f0b06c', '#17120e'];
  const passing = Array.from({ length: 5 }, (_, i) => {
    const [x, shift] = [340 + i * 80, (i - 2) * 26];
    return circle(x, 236, 27, black) + circle(x + shift, 236 - shift * 0.18, i === 2 ? 24.5 : 27, amber);
  }).join('');
  const sticker =
    rect(0, 0, 1000, 1000, amber) +
    circle(500, 500, 452, 'none', `stroke="${black}" stroke-width="7"`) +
    circle(500, 500, 434, 'none', `stroke="${black}" stroke-width="2.5"`) +
    passing +
    text('serif', '180 g', 500, 500, 268, { fill: black, align: 'center', spacing: -0.02 }) +
    rect(210, 560, 580, 3, black) +
    text('serif', 'black vinyl', 500, 668, 112, { fill: black, align: 'center' }) +
    text('serifItalic', 'with a fold-out poster', 500, 752, 62, { fill: black, align: 'center' }) +
    text('serif', common.code, 500, 846, 40, { fill: black, align: 'center', spacing: 0.08 });
  const a: Track[] = [
    ['First Contact', '6:12'],
    ['The Birds Go Quiet', '4:47'],
    ['Shadow Bands', '8:03'],
    ['A Cooler Wind', '3:39'],
  ];
  const b: Track[] = [
    ['Totality', '11:26'],
    ['Diamond Ring', '5:08'],
    ['Someone Laughed', '2:54'],
    ['Light on the Water Again', '7:31'],
  ];
  const side = (name: string, tracks: Track[]) =>
    label({
      ...common,
      side: name,
      speed: '33 rpm',
      tracks,
      head: 'serif',
      body: 'serif',
      ink,
      ground: `${rect(0, 0, 1000, 1000, night)}<defs>${small.defs}</defs><g opacity="0.8">${small.body}</g>`,
      hole: 150,
    });
  return {
    front: sheet(
      rect(0, 0, 1000, 1000, night) +
        front.body +
        lines('serif', ['Ninety Minutes', 'of Shade'], 62, 838, 104, 0.92, { fill: ink, spacing: -0.015 }) +
        text('serifItalic', 'Low Tide Orchestra', 940, 934, 40, { fill: ink, align: 'right' }),
      { title: `${common.title}, front`, defs: front.defs },
    ),
    back: sheet(
      rect(0, 0, 1000, 1000, night) +
        phases +
        text('serifItalic', 'Side A', 82, 372, 40, { fill: '#f0b06c' }) +
        text('serifItalic', 'Side B', 530, 372, 40, { fill: '#f0b06c' }) +
        trackList(a, 82, 430, 388, 'serif', 31, ink) +
        trackList(b, 530, 430, 388, 'serif', 31, ink, 5) +
        lines(
          'serif',
          [
            'Recorded in a lighthouse over one long afternoon.',
            'Strings, two pianos, a harmonium and the weather.',
            '',
            `${common.code}   ${IMPRINT}`,
          ],
          82,
          800,
          24,
          1.4,
          { fill: ink, opacity: 0.8 },
        ) +
        barcode(752, 812, 170, 104, '0 00000 00001 7'),
      { title: `${common.title}, back` },
    ),
    spine: spine(common.title, common.artist, common.code, 'serif', { ground: night, ink }),
    'label-a': side('A', a),
    'label-b': side('B', b),
    sticker: sheet(sticker, { title: `${common.title}, sticker` }),
  };
}

/** Signal Garden: plants and aerials built from quarter circles. */
export function signal(): Drawings {
  const inks = ['#c93a22', '#f1e6cf', '#182541', '#e5a32c', '#2e6f6a'] as const;
  const [red, cream, navy, ochre, teal] = inks;
  /** Tiles overlap by this much, as printers let neighbouring inks overlap: exact joints would show as fine lines. */
  const trap = 0.6;
  /** One tile. Turned in quarter steps, few shapes make a varied garden. Grounds come first, or they would cut the overlap off. */
  const tile = (
    kind: number,
    x: number,
    y: number,
    s: number,
    turn: number,
    [g, f, h]: readonly string[],
  ) => {
    const quarter = (r: number, fill: string) =>
      path(`M${-trap} ${-trap}H${round(r)}V0A${round(r)} ${round(r)} 0 0 1 0 ${round(r)}H${-trap}Z`, fill);
    const ground = rect(-trap, -trap, s + 2 * trap, s + 2 * trap, g as string);
    const shapes: Record<number, string> = {
      0: [1, 0.82, 0.64, 0.46, 0.28].map((r, i) => quarter(s * r, (i % 2 ? g : f) as string)).join(''),
      1:
        path(`M0 0A${s} ${s} 0 0 0 ${s} ${s}A${s} ${s} 0 0 0 0 0Z`, f as string) +
        circle(s / 2, s / 2, s * 0.09, g as string),
      2: circle(s / 2, s / 2, s * 0.4, f as string) + circle(s / 2, s / 2, s * 0.17, h as string),
      3:
        quarter(s, f as string) +
        `<g transform="rotate(180 ${s / 2} ${s / 2})">${quarter(s * 0.5, h as string)}</g>`,
      4: [0, 1, 2, 3]
        .map((i) =>
          rect(-trap, (i * s) / 4 - (i ? 0 : trap), s + 2 * trap, s / 8 + (i ? 0 : trap), f as string),
        )
        .join(''),
      5: [0, 90, 180, 270]
        .map(
          (a) =>
            `<g transform="rotate(${a} ${s / 2} ${s / 2})">${path(`M0 0H${s * 0.5}V${s * 0.12}A${s * 0.38} ${s * 0.38} 0 0 1 ${s * 0.12} ${s * 0.5}H0Z`, f as string)}</g>`,
        )
        .join(''),
    };
    return [ground, shapes[kind]].map(
      (part) =>
        `<g transform="translate(${round(x)} ${round(y)}) rotate(${turn} ${s / 2} ${s / 2})">${part}</g>`,
    ) as [string, string];
  };
  const garden = (
    seed: string,
    columns: number,
    rows: number,
    s: number,
    x0: number,
    y0: number,
    skip: (c: number, r: number) => boolean,
  ) => {
    const random = createRandom(seed);
    let [grounds, shapes] = ['', ''];
    let last = -1;
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < columns; c++) {
        const ground = random.int(5);
        const other = (ground + 1 + random.int(4)) % 5;
        const third = [0, 1, 2, 3, 4].filter((i) => i !== ground && i !== other)[random.int(3)] as number;
        let kind = random.int(6);
        if (kind === last) kind = (kind + 1) % 6;
        last = kind;
        const turn = random.int(4) * 90;
        if (skip(c, r)) continue;
        const colors = [inks[ground], inks[other], inks[third]] as string[];
        const drawn = tile(kind, x0 + c * s, y0 + r * s, s, turn, colors);
        grounds += drawn[0];
        shapes += drawn[1];
      }
    return grounds + shapes;
  };
  const dish = [600, 520, 440, 360, 280, 200, 120]
    .map((r, i) => path(`M1000 1000V${1000 - r}A${r} ${r} 0 0 0 ${1000 - r} 1000Z`, i % 2 ? red : cream))
    .join('');
  const a: Track[] = [
    ['Aerial', '3:21'],
    ['Greenhouse Frequencies', '4:09'],
    ['Copper Roots', '2:58'],
    ['Tuning the Hedge', '5:15'],
    ['Long Wave Bloom', '4:40'],
  ];
  const b: Track[] = [
    ['Carrier Tone', '3:47'],
    ['Pollinator', '3:02'],
    ['Rain on the Mast', '6:20'],
    ['Night Shift for Moths', '4:33'],
  ];
  const common = { title: 'Signal Garden', artist: 'Ada Verhoeven Quartet', code: 'GF 002' };
  const side = (name: string, tracks: Track[], ground: string, ink: string) =>
    label({
      ...common,
      side: name,
      speed: '33 rpm',
      tracks,
      head: 'bricolage',
      body: 'bricolageText',
      ink,
      ground:
        rect(0, 0, 1000, 1000, ground) +
        circle(500, 500, 492, 'none', `stroke="${ink}" stroke-width="10"`) +
        circle(500, 500, 62, 'none', `stroke="${ink}" stroke-width="6"`),
    });
  return {
    front: sheet(
      rect(0, 0, 1000, 1000, red) +
        garden('garden', 5, 5, 200, 0, 0, (c, r) => (c >= 2 && r >= 2) || (r >= 3 && c < 2)) +
        rect(0, 600, 400, 400, navy) +
        dish +
        text('bricolage', 'Signal', 36, 732, fitText('bricolage', 'Signal', 330), { fill: cream }) +
        text('bricolage', 'Garden', 36, 846, fitText('bricolage', 'Garden', 330), { fill: cream }) +
        lines('bricolageText', ['Ada Verhoeven', 'Quartet'], 38, 922, 30, 1.2, { fill: ochre }),
      { title: `${common.title}, front` },
    ),
    back: sheet(
      rect(0, 0, 1000, 1000, cream) +
        garden('hedge', 10, 2, 100, 0, 0, () => false) +
        text('bricolage', 'Signal Garden', 60, 330, 88, { fill: navy, spacing: -0.02 }) +
        text('bricolageText', 'Side A', 62, 412, 26, { fill: red }) +
        text('bricolageText', 'Side B', 530, 412, 26, { fill: red }) +
        trackList(a, 62, 462, 400, 'bricolageText', 27, navy) +
        trackList(b, 530, 462, 400, 'bricolageText', 27, navy, 6) +
        lines(
          'bricolageText',
          [
            'Ada Verhoeven, clarinet and modular synthesizer',
            'Tomas Lindqvist, vibraphone',
            'Ines Okafor, double bass',
            'Paul Marchetti, drums',
          ],
          62,
          760,
          22,
          1.45,
          { fill: navy },
        ) +
        text('bricolageText', `${common.code}   ${IMPRINT}`, 62, 940, 22, { fill: teal }) +
        barcode(768, 836, 170, 104, '0 00000 00002 4'),
      { title: `${common.title}, back` },
    ),
    spine: spine(common.title, common.artist, common.code, 'bricolage', { ground: red, ink: cream }),
    'label-a': side('A', a, ochre, navy),
    'label-b': side('B', b, teal, cream),
    disc: sheet(
      garden('disc', 5, 5, 200, 0, 0, () => false),
      { title: `${common.title}, picture disc` },
    ),
  };
}

/** Paper Weather: a landscape of cut paper, each sheet with its own soft shadow. */
export function paper(): Drawings {
  const [stock, ink] = ['#ece4d3', '#22262e'];
  const defs = `<filter id="lift" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="3" dy="7" stdDeviation="6" flood-color="#2a1d14" flood-opacity="0.32"/></filter><filter id="lift-small" x="-80%" y="-40%" width="260%" height="220%"><feDropShadow dx="2" dy="4" stdDeviation="3" flood-color="#2a1d14" flood-opacity="0.34"/></filter>`;
  const cut = (d: string, fill: string) => path(d, fill, 'filter="url(#lift)"');
  /** The same for something small, whose shadow is large beside it. */
  const cutSmall = (d: string, fill: string) => path(d, fill, 'filter="url(#lift-small)"');
  /** The outline of a sheet cut by hand: long curves with small corrections of the scissors. */
  const hill = (seed: string, y: number, height: number, waves: number) => {
    const random = createRandom(seed);
    const phases = [random.range(0, 6), random.range(0, 6), random.range(0, 6)];
    const points: Point[] = [];
    for (let x = -20; x <= 1020; x += 20) {
      const t = x / 1000;
      const h =
        Math.sin(t * waves * 6.28 + (phases[0] as number)) * 0.55 +
        Math.sin(t * waves * 2.3 * 6.28 + (phases[1] as number)) * 0.3 +
        Math.sin(t * waves * 5.1 * 6.28 + (phases[2] as number)) * 0.06;
      points.push([x, y - h * height + random.normal() * 0.8]);
    }
    return `${polyline(points)}L1020 1020L-20 1020Z`;
  };
  const cloud = (x: number, y: number, s: number, seed: string) => {
    const random = createRandom(seed);
    const bumps = 5;
    let d = `M${round(x - s)} ${round(y)}`;
    for (let i = 0; i < bumps; i++) {
      const w = (2 * s) / bumps;
      const r = (w / 2) * random.range(1.02, 1.35);
      d += `a${round(r)} ${round(r * random.range(1, 1.5))} 0 0 1 ${round(w)} 0`;
    }
    return `${d}q${round(s * 0.12)} ${round(s * 0.2)} ${round(-s * 0.16)} ${round(s * 0.2)}H${round(x - s * 0.9)}q${round(-s * 0.2)} ${round(-s * 0.02)} ${round(-s * 0.1)} ${round(-s * 0.2)}Z`;
  };
  const drop = (x: number, y: number, s: number) =>
    `M${round(x)} ${round(y - s)}C${round(x + s * 0.2)} ${round(y - s * 0.3)} ${round(x + s * 0.5)} ${round(y)} ${round(x + s * 0.42)} ${round(y + s * 0.36)}A${round(s * 0.45)} ${round(s * 0.45)} 0 0 1 ${round(x - s * 0.42)} ${round(y + s * 0.36)}C${round(x - s * 0.5)} ${round(y)} ${round(x - s * 0.2)} ${round(y - s * 0.3)} ${round(x)} ${round(y - s)}Z`;
  const rain = (seed: string, count: number, top: number, bottom: number, colors: readonly string[]) => {
    const random = createRandom(seed);
    return Array.from({ length: count }, (_, i) =>
      cutSmall(
        drop(
          60 + ((i * 377) % 880) + random.range(-14, 14),
          lerp(top, bottom, random.next()),
          random.range(17, 27),
        ),
        colors[i % colors.length] as string,
      ),
    ).join('');
  };
  const land =
    cut(hill('far', 700, 46, 0.9), '#9db7ad') +
    cut(hill('middle', 770, 40, 1.3), '#4f8079') +
    cut(hill('near', 850, 36, 1.1), '#27494d') +
    cut(hill('field', 908, 16, 1.7), '#d9583b');
  const sky =
    cut(`M742 268m-150 0a150 150 0 1 0 300 0a150 150 0 1 0 -300 0`, '#e6a63a') +
    cut(cloud(400, 330, 250, 'c1'), '#f7f2e6') +
    cut(cloud(700, 430, 190, 'c2'), '#c9d3cf') +
    cut(cloud(220, 470, 130, 'c3'), '#8fa5a6');
  const a: Track[] = [
    ['Barometer', '4:18'],
    ['A Fold in the Clouds', '3:55'],
    ['Drizzle, Mostly', '5:02'],
    ['Scissors', '2:11'],
  ];
  const b: Track[] = [
    ['Paper Weather', '6:44'],
    ['Umbrella Season', '3:30'],
    ['Glue and Thunder', '4:51'],
    ['Clearing by Evening', '5:27'],
  ];
  const common = { title: 'Paper Weather', artist: 'Juniper & the Forecast', code: 'GF 003' };
  const side = (name: string, tracks: Track[], ground: string, tint: string) =>
    label({
      ...common,
      side: name,
      speed: '33 rpm',
      tracks,
      head: 'fraunces',
      body: 'frauncesItalic',
      ink: tint,
      ground: rect(0, 0, 1000, 1000, ground),
    });
  return {
    front: sheet(
      rect(0, 0, 1000, 1000, stock) +
        sky +
        rain('rain', 17, 520, 650, ['#4f8079', '#27494d', '#d9583b']) +
        land +
        text('fraunces', 'Paper Weather', 500, 142, 112, { fill: ink, align: 'center', spacing: -0.02 }) +
        text('frauncesItalic', 'Juniper & the Forecast', 500, 966, 38, { fill: stock, align: 'center' }),
      { title: `${common.title}, front`, defs },
    ),
    back: sheet(
      rect(0, 0, 1000, 1000, stock) +
        rain('drops', 26, 60, 200, ['#4f8079', '#27494d', '#d9583b', '#e6a63a']) +
        text('fraunces', 'Side A', 90, 330, 34, { fill: '#d9583b' }) +
        text('fraunces', 'Side B', 540, 330, 34, { fill: '#d9583b' }) +
        trackList(a, 90, 390, 370, 'frauncesItalic', 27, ink) +
        trackList(b, 540, 390, 370, 'frauncesItalic', 27, ink, 5) +
        cut(hill('back', 720, 30, 1.2), '#4f8079') +
        cut(hill('back2', 800, 26, 1.6), '#27494d') +
        lines(
          'frauncesItalic',
          ['Songs about small changes in the sky.', `${common.code}   ${IMPRINT}`],
          90,
          908,
          24,
          1.5,
          {
            fill: stock,
          },
        ) +
        barcode(740, 840, 170, 104, '0 00000 00003 1'),
      { title: `${common.title}, back`, defs },
    ),
    spine: spine(common.title, common.artist, common.code, 'fraunces', { ground: stock, ink }),
    'label-a': side('A', a, '#e6a63a', ink),
    'label-b': side('B', b, '#27494d', stock),
  };
}

/** Night Freight: long exposures of lights on a road, running on across the open gatefold. */
export function freight(): Drawings {
  const white = '#f4f1ea';
  const defs =
    linear(
      'sky',
      [0, 0],
      [0, 1000],
      [
        [0, '#060914'],
        [0.44, '#152447'],
        [0.5, '#3a3a63'],
        [0.505, '#0a0d16'],
        [1, '#040509'],
      ],
    ) +
    `<filter id="soft" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="7"/></filter>`;
  /** Trails leave the horizon at one point and fan out towards the camera. */
  const trails = (seed: string, vanish: Point, width: number, count: number) => {
    const random = createRandom(seed);
    let glow = '';
    let core = '';
    for (let i = 0; i < count; i++) {
      const left = i % 2 === 0;
      const spread = random.next() ** 1.4;
      // Every trail ends outside the picture.
      const x = vanish[0] + (left ? -1 : 1) * width * (0.1 + spread * 2.5);
      const y = 1560 - spread * 640;
      const lift = random.range(-6, 6) - (random.next() < 0.18 ? random.range(20, 90) : 0);
      const bend: Point = [lerp(vanish[0], x, 0.3) + (left ? 40 : -40), lerp(vanish[1], y, 0.16) + lift];
      const color = left
        ? (['#ff3b2f', '#ff5a36', '#e01f2d'][random.int(3)] as string)
        : (['#fff3d6', '#ffe2a8', '#dfe9ff'][random.int(3)] as string);
      const w = random.range(0.7, 3.4);
      const at = (t: number): Point => [
        (1 - t) ** 2 * vanish[0] + 2 * (1 - t) * t * bend[0] + t * t * x,
        (1 - t) ** 2 * vanish[1] + 2 * (1 - t) * t * bend[1] + t * t * (y + lift * 2.4),
      ];
      // Wider towards the camera, like anything that comes closer.
      const band = (scale: number) => {
        const [up, down]: [Point[], Point[]] = [[], []];
        for (let k = 0; k <= 24; k++) {
          const [px, py] = at((k / 24) ** 1.6);
          const half = scale * w * (0.12 + 3.2 * (k / 24) ** 2.4);
          up.push([px, py - half]);
          down.unshift([px, py + half]);
        }
        return polygon([...up, ...down]);
      };
      const alpha = round(random.range(5, 10)) / 10;
      glow += path(band(3.4), color, `opacity="${round(alpha * 5) / 10}"`);
      core += path(band(1), color, `opacity="${alpha}"`);
    }
    return `<g filter="url(#soft)">${glow}</g>${core}`;
  };
  const lamps = (seed: string, vanish: Point, width: number) => {
    const random = createRandom(seed);
    return Array.from({ length: 70 }, () => {
      const x = vanish[0] + random.normal() * width * 0.34;
      return circle(
        x,
        vanish[1] - 2 - Math.abs(random.normal()) * 7,
        random.range(0.8, 2.4),
        random.next() < 0.7 ? '#ffd9a0' : '#bcd3ff',
        'opacity="0.9"',
      );
    }).join('');
  };
  const scene = (seed: string, vanish: Point, width: number, count: number) =>
    rect(-1000, 0, 3000, 1000, 'url(#sky)') +
    `<defs>${radial('town', vanish[0], vanish[1], width * 0.6, [
      [0, '#ffb070', 0.42],
      [0.35, '#e0705a', 0.16],
      [1, '#e0705a', 0],
    ])}</defs>` +
    rect(-1000, 0, 3000, 502, 'url(#town)') +
    lamps(seed, vanish, width) +
    trails(seed, vanish, width, count);
  const wide = scene('inside', [980, 500], 1100, 190);
  const sides: Track[][] = [
    [
      ['Loading Dock', '5:40'],
      ['Night Freight', '7:12'],
      ['Sodium', '4:26'],
    ],
    [
      ['Weighbridge', '6:01'],
      ['Two Hundred to the Border', '9:38'],
    ],
    [
      ['Cat’s Eyes', '4:55'],
      ['Tachograph', '6:47'],
      ['Radio Between Stations', '3:33'],
    ],
    [
      ['Lay-by, 4 a.m.', '8:20'],
      ['Unloading', '7:04'],
    ],
  ];
  const common = { title: 'Night Freight', artist: 'Halden Motorway Ensemble', code: 'GF 004' };
  const names = ['A', 'B', 'C', 'D'];
  const side = (i: number) =>
    label({
      ...common,
      title: 'NIGHT FREIGHT',
      side: names[i] as string,
      speed: '45 rpm',
      tracks: sides[i] as Track[],
      head: 'anton',
      body: 'jost',
      ink: i % 2 ? '#0a0d16' : white,
      ground: rect(0, 0, 1000, 1000, i % 2 ? '#f0ece2' : '#c9211e'),
    });
  const list = (i: number, x: number, y: number) =>
    text('anton', `SIDE ${names[i]}`, x, y, 30, { fill: '#ff5a36', spacing: 0.04 }) +
    trackList(sides[i] as Track[], x, y + 48, 390, 'jost', 27, white, 1);
  return {
    front: sheet(
      scene('road', [610, 500], 560, 130) +
        text('anton', 'NIGHT', 44, 250, fitText('anton', 'NIGHT', 450), { fill: white }) +
        text('anton', 'FREIGHT', 44, 442, fitText('anton', 'FREIGHT', 450) * 0.94, { fill: white }) +
        text('jostBold', 'HALDEN MOTORWAY ENSEMBLE', 956, 72, 22, {
          fill: white,
          align: 'right',
          spacing: 0.16,
        }),
      { title: `${common.title}, front`, defs },
    ),
    back: sheet(
      rect(0, 0, 1000, 1000, '#05070d') +
        `<g opacity="0.5">${scene('back', [250, 500], 420, 60)}</g>` +
        rect(0, 0, 1000, 1000, '#05070d', 'opacity="0.35"') +
        list(0, 64, 110) +
        list(1, 546, 110) +
        list(2, 64, 330) +
        list(3, 546, 330) +
        text('jost', `${common.code}   ${IMPRINT}   Two records, 45 rpm`, 64, 936, 22, { fill: white }) +
        barcode(766, 846, 170, 104, '0 00000 00004 8'),
      { title: `${common.title}, back`, defs },
    ),
    'inside-left': sheet(wide, { title: `${common.title}, inside left`, defs }),
    'inside-right': sheet(`<g transform="translate(-1000 0)">${wide}</g>`, {
      title: `${common.title}, inside right`,
      defs,
    }),
    spine: spine('NIGHT FREIGHT', 'HALDEN MOTORWAY ENSEMBLE', common.code, 'anton', {
      ground: '#c9211e',
      ink: white,
      depth: 6,
    }),
    'label-a': side(0),
    'label-b': side(1),
  };
}

/** Glasshouse: panes of tinted glass in front of one another. */
export function glasshouse(): Drawings {
  const ink = '#14392f';
  const arch = (x: number, y: number, w: number, h: number) =>
    `M${round(x)} ${round(y + h)}V${round(y + w * 0.62)}C${round(x)} ${round(y + w * 0.24)} ${round(x + w * 0.24)} ${round(y + w * 0.08)} ${round(x + w / 2)} ${round(y)}C${round(x + w * 0.76)} ${round(y + w * 0.08)} ${round(x + w)} ${round(y + w * 0.24)} ${round(x + w)} ${round(y + w * 0.62)}V${round(y + h)}Z`;
  const panes: readonly [number, number, number, number, string, string][] = [
    [-60, 330, 420, 740, '#7fc7a4', '#1f7a61'],
    [640, 300, 440, 760, '#f3b7a6', '#d8687a'],
    [170, 210, 380, 860, '#d8ecc0', '#63b58a'],
    [470, 170, 400, 900, '#f9dcae', '#ee9a72'],
    [330, 270, 340, 800, '#bfe3df', '#3d9d9b'],
  ];
  const paneDefs = panes
    .map(([x, y, , h, light, deep], i) =>
      linear(
        `p${i}`,
        [x, y],
        [x + 120, y + h],
        [
          [0, light, 0.9],
          [1, deep, 0.78],
        ],
      ),
    )
    .join('');
  /** A palm frond: leaflets along a bent stalk. */
  const frond = (x: number, y: number, reach: number, angle: number, bend: number) => {
    let d = '';
    for (let i = 2; i <= 22; i++) {
      const t = i / 22;
      const a = angle + bend * t;
      const px = x + Math.cos(angle + (bend * t) / 2) * reach * t;
      const py = y + Math.sin(angle + (bend * t) / 2) * reach * t;
      const long = reach * 0.42 * Math.sin(Math.PI * Math.min(t * 0.9 + 0.1, 1)) + 6;
      for (const s of [-1, 1]) {
        const dir = a + s * (1.15 - 0.55 * t);
        const [tx, ty] = [px + Math.cos(dir) * long, py + Math.sin(dir) * long];
        const n = dir + Math.PI / 2;
        const w = long * 0.075;
        const [mx, my] = [(px + tx) / 2, (py + ty) / 2];
        d += `M${round(px)} ${round(py)}Q${round(mx + Math.cos(n) * w)} ${round(my + Math.sin(n) * w)} ${round(tx)} ${round(ty)}Q${round(mx - Math.cos(n) * w)} ${round(my - Math.sin(n) * w)} ${round(px)} ${round(py)}Z`;
      }
    }
    return d;
  };
  const plants = (scale = 1) =>
    path(
      [
        frond(300, 1010, 620 * scale, -1.9, 0.5),
        frond(330, 1010, 560 * scale, -1.25, -0.4),
        frond(690, 1010, 640 * scale, -1.35, 0.55),
        frond(660, 1010, 560 * scale, -2.0, -0.45),
        frond(500, 1020, 700 * scale, -1.57, 0.16),
      ].join(''),
      ink,
      'opacity="0.5"',
    );
  const outlines = (stroke: string, width: number) =>
    panes
      .map(([x, y, w, h]) => path(arch(x, y, w, h), 'none', `stroke="${stroke}" stroke-width="${width}"`))
      .join('');
  const glass = panes.map(([x, y, w, h], i) => path(arch(x, y, w, h), `url(#p${i})`, 'opacity="0.82"'));
  const title = (fill: string) =>
    text('syne', 'GLASSHOUSE', 500, 112, fitText('syne', 'GLASSHOUSE', 890), { fill, align: 'center' });
  const a: Track[] = [
    ['Condensation', '4:02'],
    ['Fern Hour', '5:36'],
    ['Forty Percent Humidity', '3:48'],
    ['The Gardener’s Radio', '4:25'],
  ];
  const b: Track[] = [
    ['Glasshouse', '7:10'],
    ['Leaf Against Pane', '3:19'],
    ['Lemon Tree, Indoors', '4:57'],
    ['Closing the Vents', '6:08'],
  ];
  const common = { title: 'Glasshouse', artist: 'Mira Solenne', code: 'GF 005' };
  const side = (name: string, tracks: Track[], from: string, to: string) =>
    label({
      ...common,
      title: 'GLASSHOUSE',
      side: name,
      speed: '33 rpm',
      tracks,
      head: 'syne',
      body: 'syneText',
      ink,
      ground: `<defs>${linear(
        'g',
        [0, 0],
        [1000, 1000],
        [
          [0, from],
          [1, to],
        ],
      )}</defs>${rect(0, 0, 1000, 1000, 'url(#g)')}`,
    });
  return {
    front: sheet(
      rect(0, 0, 1000, 1000, '#f6efe2') +
        `${glass[0]}${glass[1]}${plants()}${glass[2]}${glass[3]}${glass[4]}` +
        outlines('#fffaf0', 3) +
        title(ink) +
        text('syneText', 'Mira Solenne', 500, 158, 32, { fill: ink, align: 'center', spacing: 0.08 }),
      { title: `${common.title}, front`, defs: paneDefs },
    ),
    // White where the foil goes: the frames of the panes and the title.
    foil: sheet(rect(0, 0, 1000, 1000, '#000') + outlines('#fff', 5) + title('#fff'), {
      title: `${common.title}, foil`,
    }),
    back: sheet(
      rect(0, 0, 1000, 1000, '#f6efe2') +
        path(arch(500, 70, 450, 960), 'url(#p2)') +
        `<g transform="translate(360 180) scale(0.82)">${path(frond(440, 1010, 720, -1.57, 0.2), ink, 'opacity="0.35"')}</g>` +
        text('syne', 'Side A', 62, 140, 30, { fill: ink }) +
        trackList(a, 62, 190, 400, 'syneText', 25, ink) +
        text('syne', 'Side B', 62, 420, 30, { fill: ink }) +
        trackList(b, 62, 470, 400, 'syneText', 25, ink, 5) +
        lines(
          'syneText',
          ['Written among ferns.', 'Voice, felt piano, water.', `${common.code}   ${IMPRINT}`],
          62,
          740,
          22,
          1.5,
          { fill: ink },
        ) +
        barcode(62, 850, 170, 104, '0 00000 00005 5'),
      { title: `${common.title}, back`, defs: paneDefs },
    ),
    spine: spine('GLASSHOUSE', 'MIRA SOLENNE', common.code, 'syneText', {
      ground: '#1f7a61',
      ink: '#f6efe2',
    }),
    'label-a': side('A', a, '#d8ecc0', '#7fc7a4'),
    'label-b': side('B', b, '#f9dcae', '#f3b7a6'),
  };
}

/** Magnetic North: the field lines of a few hidden magnets. */
export function magnetic(): Drawings {
  const [ground, ink] = ['#10294d', '#f3ead8'];
  const poles: readonly [number, number, number][] = [
    [300, 330, 1],
    [705, 610, -1],
    [760, 210, 0.55],
    [215, 790, -0.6],
  ];
  const field = (x: number, y: number): Point => {
    let [fx, fy] = [0, 0];
    for (const [px, py, q] of poles) {
      const [dx, dy] = [x - px, y - py];
      const r2 = dx * dx + dy * dy + 1;
      fx += (q * dx) / r2;
      fy += (q * dy) / r2;
    }
    const length = Math.hypot(fx, fy) || 1;
    return [fx / length, fy / length];
  };
  const streams = () => {
    let out = '';
    for (const [px, py, q] of poles) {
      const count = Math.round(Math.abs(q) * 92);
      for (let i = 0; i < count; i++) {
        const angle = ((i + 0.5) / count) * Math.PI * 2;
        let [x, y] = [px + Math.cos(angle) * 15, py + Math.sin(angle) * 15];
        const way = Math.sign(q);
        const points: Point[] = [[x, y]];
        for (let step = 0; step < 420; step++) {
          const [ax, ay] = field(x, y);
          const [bx, by] = field(x + ax * way * 3, y + ay * way * 3);
          x += bx * way * 6;
          y += by * way * 6;
          if (x < -40 || y < -40 || x > 1040 || y > 1040) break;
          const arrived = poles.some(([ox, oy]) => step > 4 && Math.hypot(x - ox, y - oy) < 13);
          // The curve has to reach the pole, however few steps the last piece took.
          if (step % 5 === 4 || arrived) points.push([x, y]);
          if (arrived) break;
        }
        // Lines between two poles are followed from the first one only.
        const last = points.at(-1) as Point;
        const ends = poles.some(([ox, oy]) => Math.hypot(last[0] - ox, last[1] - oy) < 16);
        if (q < 0 && ends) continue;
        out += curve(points);
      }
    }
    return out;
  };
  const drawn = path(streams(), 'none', `stroke="${ink}" stroke-width="1.7" stroke-linejoin="round"`);
  const marks = poles
    .map(([x, y, q]) => circle(x, y, 13 + Math.abs(q) * 9, q > 0 ? '#e8553a' : ink))
    .join('');
  const a: Track[] = [
    ['Declination', '9:14'],
    ['Iron Filings', '6:38'],
    ['Lodestone', '5:51'],
  ];
  const b: Track[] = [
    ['Magnetic North', '12:02'],
    ['Drift, 55 km a Year', '8:46'],
  ];
  const common = { title: 'Magnetic North', artist: 'Ferrous', code: 'GF 006' };
  const side = (name: string, tracks: Track[], paint: string, tint: string) =>
    label({
      ...common,
      side: name,
      speed: '33 rpm',
      tracks,
      head: 'mono',
      body: 'monoLight',
      ink: tint,
      ground:
        rect(0, 0, 1000, 1000, paint) +
        [470, 440].map((r) => circle(500, 500, r, 'none', `stroke="${tint}" stroke-width="2"`)).join(''),
    });
  return {
    front: sheet(
      rect(0, 0, 1000, 1000, ground) +
        drawn +
        marks +
        rect(0, 868, 380, 132, ground) +
        text('mono', 'Ferrous', 64, 912, 27, { fill: ink }) +
        text('mono', 'Magnetic North', 64, 946, 27, { fill: '#ef7a5e' }),
      { title: `${common.title}, front` },
    ),
    back: sheet(
      rect(0, 0, 1000, 1000, ground) +
        `<g opacity="0.16">${drawn}</g>` +
        text('mono', 'A', 70, 150, 54, { fill: '#ef7a5e' }) +
        trackList(a, 160, 128, 700, 'mono', 27, ink, 1, 1.8) +
        text('mono', 'B', 70, 380, 54, { fill: '#ef7a5e' }) +
        trackList(b, 160, 358, 700, 'mono', 27, ink, 4, 1.8) +
        lines(
          'monoLight',
          [
            'Five pieces for bowed steel, tape loops and',
            'a compass that would not settle.',
            '',
            `${common.code}   ${IMPRINT}`,
          ],
          70,
          800,
          24,
          1.5,
          { fill: ink },
        ) +
        barcode(760, 826, 170, 104, '0 00000 00006 2'),
      { title: `${common.title}, back` },
    ),
    spine: spine(common.title, common.artist, common.code, 'mono', { ground, ink }),
    'label-a': side('A', a, '#e8553a', '#fff4e2'),
    'label-b': side('B', b, ink, ground),
  };
}

/** A seven-inch single: a printed sun, in dots that shrink towards the horizon. */
export function sunday(): Drawings {
  const [cream, pink, orange, plum] = ['#f8ead0', '#ef6f6c', '#f39a2d', '#4b1d3f'];
  const dots = (x: number, y: number, r: number, step: number) => {
    let out = '';
    const turn = 0.42;
    for (let i = -60; i <= 60; i++)
      for (let k = -60; k <= 60; k++) {
        const px = x + (i * Math.cos(turn) - k * Math.sin(turn)) * step;
        const py = y + (i * Math.sin(turn) + k * Math.cos(turn)) * step;
        if (Math.hypot(px - x, py - y) > r) continue;
        const share = (py - (y - r)) / (2 * r);
        const size = step * (0.16 + 0.56 * share);
        out += `M${round(px - size)} ${round(py)}a${round(size)} ${round(size)} 0 1 0 ${round(2 * size)} 0a${round(size)} ${round(size)} 0 1 0 ${round(-2 * size)} 0`;
      }
    return path(out, pink, 'clip-path="url(#sun)"');
  };
  const sea = Array.from({ length: 9 }, (_, i) => {
    const y = 640 + i * i * 3.4 + i * 14;
    const h = 6 + i * 3.6;
    const wave: Point[] = [];
    const under: Point[] = [];
    for (let x = -10; x <= 1010; x += 12) {
      const lift = Math.sin(x / (26 + i * 9) + i * 1.9) * (1.6 + i * 0.9);
      wave.push([x, y + lift]);
      under.unshift([x, y + h + lift * 0.4]);
    }
    return path(polygon([...wave, ...under]), i % 2 ? pink : plum);
  }).join('');
  const defs = `<clipPath id="sun"><circle cx="500" cy="450" r="300"/></clipPath>`;
  const common = { title: 'Slowly, Sunday', artist: 'The Postcards', code: 'GF 007' };
  const side = (name: string, title: string, time: string, paint: string, tint: string) =>
    label({
      ...common,
      title,
      side: name,
      speed: '45 rpm',
      tracks: [[common.artist, time]],
      head: 'shrikhand',
      body: 'jostBold',
      ink: tint,
      small: true,
      hole: 240,
      ground:
        rect(0, 0, 1000, 1000, paint) + circle(500, 500, 488, 'none', `stroke="${tint}" stroke-width="7"`),
    });
  return {
    front: sheet(
      rect(0, 0, 1000, 1000, cream) +
        circle(500, 450, 300, orange) +
        dots(500, 450, 306, 21) +
        rect(0, 640, 1000, 360, cream) +
        sea +
        text('shrikhand', 'Slowly, Sunday', 500, 190, fitText('shrikhand', 'Slowly, Sunday', 860), {
          fill: plum,
          align: 'center',
        }) +
        text('jostBold', 'THE POSTCARDS', 500, 254, 34, { fill: plum, align: 'center', spacing: 0.3 }),
      { title: `${common.title}, front`, defs },
    ),
    back: sheet(
      rect(0, 0, 1000, 1000, orange) +
        text('shrikhand', 'Slowly, Sunday', 500, 330, 96, { fill: plum, align: 'center' }) +
        text('jostBold', 'SIDE A   3:12', 500, 392, 28, { fill: cream, align: 'center', spacing: 0.2 }) +
        text('shrikhand', 'Window Seat', 500, 560, 96, { fill: plum, align: 'center' }) +
        text('jostBold', 'SIDE B   2:47', 500, 622, 28, { fill: cream, align: 'center', spacing: 0.2 }) +
        text('jostBold', `${common.code}   ${IMPRINT}`, 70, 924, 24, { fill: plum }) +
        barcode(750, 836, 180, 108, '0 00000 00007 9'),
      { title: `${common.title}, back` },
    ),
    spine: spine(common.title, common.artist, common.code, 'jostBold', {
      ground: plum,
      ink: cream,
      height: 185,
    }),
    'label-a': side('A', 'Slowly, Sunday', '3:12', orange, plum),
    'label-b': side('B', 'Window Seat', '2:47', pink, cream),
  };
}

/** A box of three records: rooms in parallel projection, some of them lit. */
export function rooms(): Drawings {
  const [ground, ink] = ['#d9d3c5', '#25282b'];
  const COS = Math.cos(Math.PI / 6);
  const plan = (seed: string, across: number, down: number, s: number, x0: number, y0: number) => {
    const random = createRandom(seed);
    let out = '';
    const tones = [
      ['#b8b09f', '#cfc8b8', '#8d8778'],
      ['#7e8c8d', '#a3afae', '#566365'],
      ['#c46a42', '#df8d5f', '#8f4527'],
      ['#33474d', '#4d646a', '#1e2e33'],
      ['#d8a848', '#eec673', '#a37a27'],
    ];
    for (let r = 0; r < down; r++)
      for (let c = 0; c < across; c++) {
        const cx = x0 + (c + (r % 2 ? 0.5 : 0)) * s * COS * 2;
        const cy = y0 + r * s * 1.5;
        const [left, right, floor] = tones[random.int(5)] as [string, string, string];
        const at = (u: number, v: number, w: number): Point => [
          cx + (u - v) * s * COS,
          cy + (u + v) * s * 0.5 - w * s,
        ];
        // Looking into a corner from above: two walls and a floor.
        out += path(polygon([at(0, 0, 0), at(0, 1, 0), at(0, 1, 1), at(0, 0, 1)]), left);
        out += path(polygon([at(0, 0, 0), at(1, 0, 0), at(1, 0, 1), at(0, 0, 1)]), right);
        out += path(polygon([at(0, 0, 0), at(1, 0, 0), at(1, 1, 0), at(0, 1, 0)]), floor);
        const kind = random.int(4);
        if (kind === 0) {
          // A window, and its light on the floor.
          out += path(
            polygon([at(0.3, 0, 0.38), at(0.7, 0, 0.38), at(0.7, 0, 0.8), at(0.3, 0, 0.8)]),
            '#fbf0cf',
          );
          out += path(
            polygon([at(0.34, 0.24, 0), at(0.74, 0.24, 0), at(0.84, 0.74, 0), at(0.44, 0.74, 0)]),
            '#fbf0cf',
            'opacity="0.55"',
          );
        } else if (kind === 1) {
          out += path(
            polygon([at(0, 0.36, 0), at(0, 0.66, 0), at(0, 0.66, 0.68), at(0, 0.36, 0.68)]),
            ink,
            'opacity="0.85"',
          );
        } else if (kind === 2) {
          // Stairs against the right wall.
          for (let i = 0; i < 5; i++) {
            const [a, b, h] = [0.1 + i * 0.16, 0.26 + i * 0.16, 0.12 * (i + 1)];
            out += path(polygon([at(a, 0.34, 0), at(b, 0.34, 0), at(b, 0.34, h), at(a, 0.34, h)]), left);
            out += path(polygon([at(a, 0, h), at(b, 0, h), at(b, 0.34, h), at(a, 0.34, h)]), '#f1e9d8');
          }
        } else {
          // A table with a lamp above it.
          out += path(
            polygon([at(0.3, 0.3, 0.26), at(0.72, 0.3, 0.26), at(0.72, 0.72, 0.26), at(0.3, 0.72, 0.26)]),
            '#f1e9d8',
          );
          const lamp = at(0.5, 0.5, 0.78);
          out += circle(lamp[0], lamp[1], s * 0.085, '#fbf0cf');
        }
      }
    return out;
  };
  const a: Track[] = [
    ['Entrance Hall', '7:20'],
    ['A Room for Coats', '4:16'],
    ['Stairs, Going Down', '9:05'],
  ];
  const b: Track[] = [
    ['The Lamp Was On', '10:31'],
    ['Dust in the Library', '8:44'],
  ];
  const common = { title: 'Atlas of Quiet Rooms', artist: 'Oren Vael', code: 'GF 008' };
  const side = (name: string, tracks: Track[], paint: string, tint: string) =>
    label({
      ...common,
      side: name,
      speed: '33 rpm',
      tracks,
      head: 'jostBold',
      body: 'jost',
      ink: tint,
      ground: rect(0, 0, 1000, 1000, paint),
    });
  const s = 101;
  return {
    front: sheet(
      rect(0, 0, 1000, 1000, ground) +
        plan('atlas', 7, 6, s, -20, 10) +
        rect(0, 762, 1000, 238, ground) +
        text('jostBold', 'Atlas of Quiet Rooms', 56, 868, fitText('jostBold', 'Atlas of Quiet Rooms', 720), {
          fill: ink,
          spacing: -0.01,
        }) +
        text('jost', 'Oren Vael', 58, 924, 34, { fill: ink }) +
        text('jost', 'Three records', 944, 924, 34, { fill: ink, align: 'right' }),
      { title: `${common.title}, front` },
    ),
    back: sheet(
      rect(0, 0, 1000, 1000, ground) +
        text('jostBold', 'Records one to three', 60, 110, 40, { fill: ink }) +
        trackList([...a, ...b], 60, 180, 420, 'jost', 27, ink) +
        trackList(
          [
            ['Kitchen, Before Six', '6:52'],
            ['Someone Upstairs', '5:39'],
            ['Corridor', '12:18'],
            ['Winter Garden', '9:27'],
            ['The Last Switch', '14:03'],
          ],
          530,
          180,
          410,
          'jost',
          27,
          ink,
          6,
        ) +
        `<g transform="translate(0 470)"><svg width="1000" height="300" viewBox="0 0 1000 300">${plan('back', 7, 3, 101, -20, 0)}</svg></g>` +
        text('jost', `${common.code}   ${IMPRINT}`, 60, 930, 24, { fill: ink }) +
        barcode(770, 836, 170, 104, '0 00000 00008 6'),
      { title: `${common.title}, back` },
    ),
    spine: spine(common.title, common.artist, common.code, 'jostBold', {
      ground: '#33474d',
      ink: '#f1e9d8',
      depth: 24,
    }),
    'label-a': side('A', a, '#d8a848', ink),
    'label-b': side('B', b, '#33474d', '#f1e9d8'),
  };
}
