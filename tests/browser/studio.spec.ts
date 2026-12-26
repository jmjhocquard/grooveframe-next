import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import type { GrooveframeConfig } from '@grooveframe/core';
import type { GrooveframeElement } from '@grooveframe/viewer';
import { expect, type Locator, type Page, test } from '@playwright/test';

/** The studio, used as a person uses it. Its own server runs beside the one of the other tests. */
const STUDIO = `http://localhost:${process.env['STUDIO_PORT'] ?? 4394}/`;
const RULES = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
// Software rendering takes its time, and the smaller the stage the better.
test.use({ viewport: { width: 780, height: 500 } });

const problems = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  const found: string[] = [];
  problems.set(page, found);
  page.on('pageerror', (error) => found.push(error.message));
  await page.goto(STUDIO);
  await page.locator('groove-frame[data-shown]').waitFor();
});
test.afterEach(({ page }) => {
  expect(problems.get(page)).toEqual([]);
});

const map = (page: Page, name: string) =>
  page.getByRole('navigation').getByRole('button', { name, exact: true });
/** What the engine was given. */
const shown = (page: Page) =>
  page.evaluate(
    () => (document.querySelector('groove-frame') as GrooveframeElement).config,
  ) as Promise<GrooveframeConfig>;
const projects = (page: Page) => page.getByRole('button', { name: 'Projects', exact: true });
const title = (page: Page) => page.getByRole('heading', { level: 1 });
const field = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });
const saved = (page: Page) =>
  page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((done, fail) => {
      const open = indexedDB.open('grooveframe-studio');
      open.onsuccess = () => done(open.result);
      open.onerror = () => fail(open.error);
    });
    const all = (store: string) =>
      new Promise<unknown[]>((done) => {
        const query = db.transaction(store).objectStore(store).getAll();
        query.onsuccess = () => done(query.result);
      });
    const [projects, images] = [await all('projects'), await all('images')];
    db.close();
    return {
      projects: projects as { title: string; config: Record<string, never> }[],
      images: images.length,
    };
  });

test('changes the product, takes changes back, and still has them after a reload', async ({ page }) => {
  await map(page, 'Package').click();
  await page.getByRole('radio', { name: 'Linen' }).check();
  await expect.poll(async () => (await shown(page)).packaging?.finish).toBe('linen');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(async () => (await shown(page)).packaging?.finish).toBe('gloss');
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect.poll(async () => (await shown(page)).packaging?.finish).toBe('linen');
  await expect.poll(async () => JSON.stringify((await saved(page)).projects)).toContain('linen');
  await page.reload();
  await page.locator('groove-frame[data-shown]').waitFor();
  expect((await shown(page)).packaging?.finish).toBe('linen');
  await expect(title(page)).toHaveText('Signal Garden');
});

test('opens a scene that a link asks for, once, and keeps the work that was there', async ({ page }) => {
  const before = await page.evaluate(() => sessionStorage.getItem('grooveframe-studio-last'));
  await page.goto(`${STUDIO}?scene=box`);
  await page.locator('groove-frame[data-shown]').waitFor();
  await expect.poll(async () => (await shown(page)).packaging?.type).toBe('box');
  expect(new URL(page.url()).search).toBe('');
  const made = await page.evaluate(() => sessionStorage.getItem('grooveframe-studio-last'));
  expect(made).not.toBe(before);
  // Loading the page again goes on with it instead of beginning another.
  await page.reload();
  await page.locator('groove-frame[data-shown]').waitFor();
  await expect.poll(async () => (await shown(page)).packaging?.type).toBe('box');
  expect(await page.evaluate(() => sessionStorage.getItem('grooveframe-studio-last'))).toBe(made);
});

test('takes a typed value, a scale and a reset, and makes one step of each', async ({ page }) => {
  await map(page, 'Record').click();
  const amount = field(page, 'Amount, %');
  await amount.fill('80');
  await amount.press('Enter');
  await expect.poll(async () => (await shown(page)).records?.[0]?.amount).toBe(0.8);
  // More than the format allows ends at its limit.
  await amount.fill('900');
  await amount.press('Enter');
  await expect.poll(async () => (await shown(page)).records?.[0]?.amount).toBe(1);
  await amount.blur();
  const scale = page.getByRole('slider', { name: 'Amount' });
  await scale.focus();
  for (let i = 0; i < 5; i++) await scale.press('ArrowLeft');
  await expect.poll(async () => (await shown(page)).records?.[0]?.amount).toBe(0.95);
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await shown(page)).records?.[0]?.amount).toBe(1);
});

test('marks only what was changed since the project started, and leads back to that', async ({ page }) => {
  // The example differs from the defaults of the format in many places. None of them is a change.
  await map(page, 'Record').click();
  const marks = page.locator('.mark.changed');
  await expect(page.getByRole('radio', { name: 'Splatter' })).toBeChecked();
  await expect(marks).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Reset these settings' })).toHaveCount(0);
  const amount = field(page, 'Amount, %');
  const before = await amount.inputValue();
  expect(before).not.toBe('50');
  await amount.fill('81');
  await amount.press('Enter');
  await expect(marks).toHaveCount(1);
  await expect.poll(async () => JSON.stringify((await saved(page)).projects)).toContain('0.81');
  await page.reload();
  await page.locator('groove-frame[data-shown]').waitFor();
  await map(page, 'Record').click();
  await expect(amount).toHaveValue('81');
  await page.getByRole('button', { name: 'Reset amount' }).click();
  await expect(amount).toHaveValue(before);
  await expect(marks).toHaveCount(0);
});

test('says at the first visit that this is an example, and never again', async ({ page }) => {
  const welcome = page.getByRole('complementary', { name: 'Welcome' });
  await expect(welcome).toBeVisible();
  await welcome.getByRole('button', { name: 'Start your own' }).click();
  // What someone comes for stands before the examples.
  const order = await page
    .locator('dialog')
    .locator('h3, .actions button')
    .evaluateAll((all) => all.map((each) => each.textContent));
  expect(order).toEqual([
    'New project',
    'Open a file',
    'This project',
    'Your projects in this browser',
    'Start from an example',
  ]);
  await page.keyboard.press('Escape');
  await welcome.getByRole('button', { name: 'Close the welcome' }).click();
  await expect(welcome).toHaveCount(0);
  await page.reload();
  await page.locator('groove-frame[data-shown]').waitFor();
  await expect(welcome).toHaveCount(0);
});

test('keeps everything in reach on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const areas = page.getByRole('navigation', { name: 'Scene' }).getByRole('button');
  await expect(areas).toHaveText(['Light', 'View', 'Motion', 'Export']);
  await page.getByRole('navigation').getByRole('button', { name: 'Stickers' }).click();
  await page.getByRole('button', { name: 'Add a sticker' }).click();
  for (const area of await areas.all()) await expect(area).toBeInViewport({ ratio: 1 });
  // The parts without a picture stand still, and none of the strip's names is cut.
  await map(page, 'Package').click();
  await page.getByRole('radio', { name: 'Gatefold' }).check();
  const parts = page.getByRole('navigation', { name: 'Parts of the package' });
  for (const name of [/^Package/, /^Inner$/, /^Shrink-wrap/, /^Stickers/])
    await expect(parts.getByRole('button', { name })).toBeInViewport({ ratio: 1 });
  const squeezed = await parts
    .locator('.parts .name')
    .evaluateAll((names) => names.filter((name) => name.scrollWidth > name.clientWidth + 1).length);
  expect(squeezed).toBe(0);
  await page.getByRole('radio', { name: 'Sleeve' }).check();
  // Nothing lies on a handle, with guides or without.
  await map(page, 'Front').click();
  await page.getByRole('button', { name: 'Crop on the stage' }).click();
  const covered = () =>
    page.locator('.handle').evaluateAll(
      (handles) =>
        handles.filter((handle) => {
          const { left, top, width, height } = handle.getBoundingClientRect();
          return document.elementFromPoint(left + width / 2, top + height / 2) !== handle;
        }).length,
    );
  expect(await covered()).toBe(0);
  await page.getByRole('button', { name: 'Guides' }).click();
  expect(await covered()).toBe(0);
  await page.getByRole('button', { name: 'Done' }).click();
  // The clips fold away, and saving a picture needs the playhead only.
  await map(page, 'Motion').click();
  await page.getByRole('button', { name: 'Turntable' }).click();
  await expect(page.getByRole('button', { name: 'Turntable' })).toHaveAttribute('aria-pressed', 'true');
  const clips = page.getByRole('button', { name: 'Timeline of clips' });
  const clip = page.getByRole('button', { name: /^Turn from/ });
  await expect(clip).toHaveCount(0);
  await clips.click();
  await expect(clip).toBeVisible();
  // Two lines of clips can be seen without scrolling.
  await page.getByLabel('Add a movement').selectOption('Tilt');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Tilt from/ })).toBeInViewport({ ratio: 1 });
  await map(page, 'Export').click();
  await expect(page.getByRole('slider', { name: 'Playhead' })).toBeVisible();
  await expect(clips).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Save picture/ })).toBeInViewport({ ratio: 1 });
});

test('shows a part while it is edited without changing the scene', async ({ page }) => {
  const before = await saved(page);
  await map(page, 'Back').click();
  await expect.poll(async () => (await shown(page)).camera?.preset).toBe('rear');
  await page.getByRole('button', { name: 'Whole scene' }).click();
  await expect.poll(async () => (await shown(page)).camera?.preset).toBe('partly-out');
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
  expect((await saved(page)).projects).toEqual(before.projects);
});

test('crops on the stage by pointer and keyboard', async ({ page }) => {
  await map(page, 'Front').click();
  await page.getByRole('button', { name: 'Crop on the stage' }).click();
  const sheet = page.getByRole('group', { name: 'Front, flat' });
  await expect(sheet).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(field(page, 'Shift right, %')).toHaveValue('0.3');
  await page.getByRole('button', { name: 'Undo' }).click();
  const box = (await sheet.boundingBox()) as { x: number; y: number; width: number; height: number };
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height / 2, { steps: 3 });
  await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.4, { steps: 3 });
  await page.mouse.up();
  const { x, y } = (await shown(page)).artwork?.front ?? {};
  expect(x).toBeCloseTo(0.25, 1);
  expect(y).toBeCloseTo(0.1, 1);
  // One movement of the hand is one step.
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(field(page, 'Shift right, %')).toHaveValue('0');
  // An image that just fills the surface has no bleed; a larger one has.
  await page.getByRole('button', { name: 'Guides' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'bleed that a printer needs' })).toBeVisible();
  await sheet.focus();
  await page.keyboard.press('+');
  await expect(page.getByRole('status').filter({ hasText: 'fills the 3 mm of bleed' })).toBeVisible();
  const found = await new AxeBuilder({ page }).include('.proof').withTags(RULES).analyze();
  expect(found.violations.map(({ id }) => id)).toEqual([]);
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('button', { name: 'Crop on the stage' })).toBeFocused();
});

test('cancels cropping, and turns an image by a handle that is always in reach', async ({ page }) => {
  await map(page, 'Front').click();
  const crop = page.getByRole('button', { name: 'Crop on the stage' });
  await crop.click();
  const sheet = page.getByRole('group', { name: 'Front, flat' });
  const front = async () => (await shown(page)).artwork?.front;
  const before = await front();
  // Far larger than the surface, so that its corners lie outside of the window.
  await field(page, 'Size, %').fill('400');
  await field(page, 'Size, %').press('Enter');
  const handle = page.locator('.handle.turn');
  await expect(handle).toBeInViewport({ ratio: 1 });
  const [knob, box] = [await handle.boundingBox(), await sheet.boundingBox()];
  if (!knob || !box) throw new Error('nothing to turn');
  expect(knob.y + knob.height).toBeLessThan(box.y);
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(knob.x + knob.width / 2, knob.y + knob.height / 2);
  await page.mouse.down();
  // From twelve o'clock to nine: a quarter against the clock.
  await page.mouse.move(middle.x - 80, middle.y - 80, { steps: 3 });
  await page.mouse.move(middle.x - 120, middle.y, { steps: 3 });
  await page.mouse.up();
  await expect.poll(async () => Math.round((await front())?.rotation ?? 0)).toBe(90);
  // The handle has gone along to the left side, and can still be taken.
  const after = await handle.boundingBox();
  expect((after?.x ?? 0) + (after?.width ?? 0)).toBeLessThan(box.x);
  await expect(handle).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet).toBeHidden();
  await expect(crop).toBeFocused();
  await expect.poll(front).toEqual(before);
  // It was one step, which can be taken back like any other.
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(async () => (await front())?.zoom).toBe(4);
  await page.getByRole('button', { name: 'Redo' }).click();
  // Without a change there is nothing to undo. Escape does the same as Cancel.
  await crop.click();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect.poll(front).toEqual(before);
});

test('invites an image where there is none, and shows the inside of a gatefold', async ({ page }) => {
  await map(page, 'Package').click();
  const preset = async () => (await shown(page)).camera?.preset;
  const scene = await preset();
  await page.getByRole('radio', { name: 'Gatefold' }).check();
  // Closed it would look like a sleeve. This is a view only: the scene keeps its own.
  await expect.poll(preset).toBe('open-gatefold');
  const open = page.getByRole('switch', { name: 'Show it open' });
  await expect(open).toBeChecked();
  await open.uncheck();
  await expect.poll(preset).toBe(scene);
  for (const name of ['Inside left', 'Inside right']) {
    const empty = map(page, name).locator('.flat.empty');
    await expect(empty).toBeVisible();
    // The plus is legible on the material, which is nearly black here.
    const [ink, ground] = await empty.evaluate((element) => {
      const { color, backgroundColor } = getComputedStyle(element);
      return [color, backgroundColor].map((each) => Number(/\d+/.exec(each)?.[0]));
    });
    expect(Math.abs((ink as number) - (ground as number))).toBeGreaterThan(120);
  }
  await expect(map(page, 'Front').locator('.flat.empty')).toHaveCount(0);
  await map(page, 'Package').click();
  await expect(open).not.toBeChecked();
  await page.getByRole('radio', { name: 'Box', exact: true }).check();
  await open.check();
  await expect.poll(async () => (await shown(page)).pose?.open).toBe(1);
  await page.getByRole('radio', { name: 'None' }).check();
  await expect(open).toHaveCount(0);
  // What this package cannot show says why.
  await map(page, 'View').click();
  await expect(page.getByRole('radio', { name: /^Gatefold open Needs a gatefold/ })).toBeDisabled();
  await map(page, 'Motion').click();
  await expect(
    page.getByRole('button', { name: /^Open and close Needs a gatefold or a box/ }),
  ).toBeDisabled();
});

test('says Auto where a number is worked out, and takes the word back', async ({ page }) => {
  await map(page, 'Package').click();
  const spine = field(page, 'Spine, mm');
  await expect(spine).toHaveValue('Auto');
  await spine.fill('6');
  await spine.press('Enter');
  await expect(spine).toHaveValue('6');
  await expect.poll(async () => (await shown(page)).packaging?.spine).toBe(6);
  await spine.fill('auto');
  await spine.press('Enter');
  await expect(spine).toHaveValue('Auto');
  await expect.poll(async () => (await shown(page)).packaging?.spine).toBe(0);
});

/** Just inside of the outline there is the sticker on all four sides, and just outside there is not. */
const isOutlined = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(() => {
        const rim = document.querySelector<SVGPolygonElement>('.held .rim');
        const origin = rim?.ownerSVGElement?.getBoundingClientRect();
        if (!rim || !origin) return 'nothing';
        const stage = document.querySelector('groove-frame') as GrooveframeElement;
        // The shape alone: Firefox counts the thickness of the line as part of the box on the screen, Chromium does not.
        const { x, y, width, height } = rim.getBBox();
        const [left, top] = [origin.left + x, origin.top + y];
        const on = (x: number, y: number) =>
          stage.partsAt(left + width / 2 + x * width, top + height / 2 + y * height)[0]?.part === 'sticker';
        return [0.46, 0.54].map((far) => [on(far, 0), on(-far, 0), on(0, far), on(0, -far)].join()).join(' ');
      }),
    )
    .toBe('true,true,true,true false,false,false,false');

/**
 * Turns the selected sticker by its round handle, from twelve o'clock to nine: a quarter against the clock. The pointer stands on whole
 * pixels, because Firefox rounds others, and half a pixel is half a degree here. Returns the angle between exactly these places.
 */
const turnByHand = async (page: Page) => {
  const [rim, knob] = [
    await page.locator('.held .rim').last().boundingBox(),
    await page.locator('.held .turner').boundingBox(),
  ];
  if (!rim || !knob) throw new Error('nothing to turn');
  const [x, y] = [rim.x + rim.width / 2, rim.y + rim.height / 2];
  const from = [Math.round(knob.x + knob.width / 2), Math.round(knob.y + knob.height / 2)] as const;
  const to = [Math.round(x - 60), Math.round(y)] as const;
  expect(from[1]).toBeLessThan(y);
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(Math.round(x - 30), Math.round(y - 30), { steps: 3 });
  await page.mouse.move(...to, { steps: 3 });
  await page.mouse.up();
  const angle = ([across, down]: readonly [number, number]) =>
    (Math.atan2(y - down, across - x) * 180) / Math.PI;
  return (angle(to) - angle(from) + 360) % 360;
};

test('outlines a sticker on the back and on a bare record too, and turns it with the hand', async ({
  page,
}) => {
  await map(page, 'Stickers').click();
  await page.getByRole('button', { name: 'Add a sticker' }).click();
  const sticker = async () => (await shown(page)).stickers?.[0];
  const rotation = async () => (await sticker())?.rotation;
  // The engine has the change and has drawn it. Before that the outline of the view before is still there, and right for that one.
  const drawn = () =>
    page.evaluate(() => (document.querySelector('groove-frame') as GrooveframeElement).ready);
  const turn = async () => {
    await drawn();
    await isOutlined(page);
    const angle = await turnByHand(page);
    await expect.poll(rotation).toBeCloseTo(angle, 0);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(rotation).toBe(0);
  };
  await page.getByRole('radio', { name: 'Back', exact: true }).check();
  await expect.poll(async () => (await sticker())?.surface).toBe('back');
  await turn();
  await page.getByRole('radio', { name: 'Front', exact: true }).check();
  await map(page, 'Package').click();
  await page.getByRole('radio', { name: 'None', exact: true }).check();
  await map(page, 'Stickers, 1').click();
  await page.getByRole('button', { name: /^Sticker 1/ }).click();
  await field(page, 'Shift right, mm').fill('60');
  await field(page, 'Shift right, mm').press('Enter');
  await expect.poll(async () => (await sticker())?.x).toBe(60);
  await turn();
});

test('adds a sticker and moves it on the product', async ({ page }) => {
  await page.getByRole('navigation').getByRole('button', { name: 'Stickers' }).click();
  await page.getByRole('button', { name: 'Add a sticker' }).click();
  const place = () =>
    page.evaluate(async () => {
      const element = document.querySelector('groove-frame') as GrooveframeElement;
      await element.ready;
      const box = element.getBoundingClientRect();
      for (let y = box.top + 4; y < box.bottom; y += 6)
        for (let x = box.left + 4; x < box.right; x += 6)
          if (element.partsAt(x, y)[0]?.part === 'sticker') return { x: x + 6, y: y + 12 };
      return null;
    });
  await expect.poll(place).not.toBeNull();
  // A pressed button stays readable under the pointer.
  await page.getByRole('button', { name: 'This part' }).hover();
  const contrast = await new AxeBuilder({ page }).include('.views').withRules(['color-contrast']).analyze();
  expect(contrast.violations).toEqual([]);
  // The map says where it belongs, and an outline on the stage which one it is.
  await expect(map(page, 'Stickers, 1')).toHaveAttribute('aria-current', 'true');
  await isOutlined(page);
  const centre = async (selector: string) => {
    const box = await page.locator(selector).last().boundingBox();
    if (!box) throw new Error(`${selector} is missing`);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const middle = await centre('.held .rim');
  const angle = await turnByHand(page);
  await expect.poll(async () => (await shown(page)).stickers?.[0]?.rotation).toBeCloseTo(angle, 0);
  expect((await centre('.held .turner')).x).toBeLessThan(middle.x);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(async () => (await shown(page)).stickers?.[0]?.rotation).toBe(0);
  // In another view the outline goes along.
  await page.getByRole('button', { name: 'Whole scene' }).click();
  await expect.poll(async () => (await shown(page)).camera?.preset).toBe('partly-out');
  await page.evaluate(() => (document.querySelector('groove-frame') as GrooveframeElement).ready);
  await isOutlined(page);
  await page.getByRole('button', { name: 'This part' }).click();
  // From behind there is nothing to take hold of.
  const more = page.getByRole('button', { name: 'Buttons to turn and zoom' });
  if (await more.isVisible()) await more.click();
  for (let i = 0; i < 6; i++) await page.getByRole('button', { name: 'Turn left' }).click();
  await expect(page.locator('.held')).toHaveCount(0);
  await page.getByRole('button', { name: 'Turn back' }).click();
  await expect(page.locator('.held')).toBeVisible();
  const from = (await place()) as { x: number; y: number };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x - 60, from.y + 60, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await shown(page)).stickers?.[0]?.x).toBeLessThan(60);
  expect((await shown(page)).stickers?.[0]?.y).toBeLessThan(60);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(async () => (await shown(page)).stickers?.[0]?.x).toBe(90);
  // Without a pointer: the keys that turn the product move the selected sticker.
  await page.locator('groove-frame').evaluate((element) => {
    element.shadowRoot?.querySelector<HTMLElement>('[tabindex]')?.focus();
  });
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Shift+ArrowUp');
  await page.keyboard.press(',');
  await expect
    .poll(async () => {
      const { x, y, rotation } = (await shown(page)).stickers?.[0] ?? {};
      return [x, y, rotation];
    })
    .toEqual([89, 100, 1]);
  await expect(page.getByRole('button', { name: 'Turn back' })).toBeHidden();
  await page.getByRole('button', { name: 'Remove', exact: true }).last().click();
  await expect.poll(async () => (await shown(page)).stickers?.length).toBe(0);
});

test('gives one record of an album a label of its own', async ({ page }) => {
  await map(page, 'Record').click();
  await page.getByRole('button', { name: /^Add/ }).click();
  await expect(map(page, 'Label C')).toBeVisible();
  await map(page, 'Label C').click();
  // The view brings the second record out alone.
  await expect.poll(async () => (await shown(page)).pose?.only).toBe(1);
  const shared = (await shown(page)).artwork?.labelA?.src;
  await expect(page.getByRole('radio', { name: 'Every record' })).toBeChecked();
  await page.getByRole('radio', { name: 'This one only' }).check();
  await page.locator('.settings input[type=file]').setInputFiles({
    name: 'side-c.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="#c33"/></svg>',
    ),
  });
  await expect.poll(async () => (await shown(page)).records?.[1]?.artwork?.labelA?.src).toMatch(/^blob:/);
  const now = await shown(page);
  expect(now.artwork?.labelA?.src).toBe(shared);
  expect(now.records?.[0]?.artwork?.labelA ?? null).toBeNull();
  await page.getByRole('radio', { name: 'Every record' }).check();
  await expect.poll(async () => (await shown(page)).records?.[1]?.artwork?.labelA ?? null).toBeNull();
});

test('keeps an image of its own through a project file', async ({ page }) => {
  await map(page, 'Front').click();
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#0a7"/></svg>';
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Replace image' }).click(),
  ]);
  await chooser.setFiles({ name: 'mine.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg) });
  await page.getByRole('radio', { name: 'Whole' }).check();
  await expect.poll(async () => (await shown(page)).artwork?.front?.fit).toBe('contain');
  expect((await shown(page)).artwork?.front?.src).toMatch(/^blob:/);
  await map(page, 'Export').click();
  await page.getByRole('radio', { name: 'Project file' }).check();
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save project file' }).click(),
  ]);
  expect(file.suggestedFilename()).toBe('signal-garden.grooveframe.json');
  const text = await readFile(await file.path(), 'utf8');
  expect(text).toContain(Buffer.from(svg).toString('base64'));

  await projects(page).click();
  await page.getByRole('button', { name: 'New project' }).click();
  await expect(title(page)).toHaveText('Untitled record');
  await projects(page).click();
  const [open] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Open a file' }).click(),
  ]);
  await open.setFiles({ name: 'back.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await expect(page.getByRole('status')).toHaveText('Opened.');
  await expect.poll(async () => (await shown(page)).artwork?.front?.fit).toBe('contain');
  expect((await saved(page)).projects).toHaveLength(3);
});

test('says what is wrong with a file and keeps the work', async ({ page }) => {
  await projects(page).click();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Open a file' }).click(),
  ]);
  await chooser.setFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{ nope') });
  await expect(page.getByRole('alert')).toBeVisible();
  expect((await saved(page)).projects).toHaveLength(1);
  await expect(title(page)).toHaveText('Signal Garden');
});

test('asks before it opens a file that loads images from elsewhere', async ({ page }) => {
  const asked: string[] = [];
  await page.route('https://pictures.example/**', (route) => route.abort());
  let answer = false;
  page.on('dialog', async (dialog) => {
    asked.push(dialog.message());
    await (answer ? dialog.accept() : dialog.dismiss());
  });
  const take = async () => {
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: 'Open a file' }).click(),
    ]);
    const text = JSON.stringify({ artwork: { front: { src: 'https://pictures.example/a.png' } } });
    await chooser.setFiles({ name: 'far.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  };
  await projects(page).click();
  await take();
  await expect.poll(() => asked.length).toBe(1);
  expect(asked[0]).toContain('pictures.example');
  expect((await saved(page)).projects).toHaveLength(1);
  answer = true;
  if (!(await page.getByRole('button', { name: 'Open a file' }).isVisible())) await projects(page).click();
  await take();
  await expect.poll(async () => (await saved(page)).projects.length).toBe(2);
});

test('does not open a project again that took the page down', async ({ page }) => {
  // What is left behind when the page died while it was opening its only project.
  await page.evaluate(() => {
    const id = localStorage.getItem('grooveframe-studio-last') as string;
    addEventListener('pagehide', () => localStorage.setItem('grooveframe-studio-opening', id));
  });
  await page.reload();
  await page.locator('groove-frame[data-shown]').waitFor();
  await expect(page.getByRole('alert')).toContainText('was not opened');
  expect((await saved(page)).projects).toHaveLength(2);
  // Leaving in good order is not mistaken for that.
  await page.reload();
  await page.locator('groove-frame[data-shown]').waitFor();
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect((await saved(page)).projects).toHaveLength(2);
});

test('does not give up work that could not be stored', async ({ page }) => {
  test.slow();
  await page.evaluate(() => {
    const { put } = IDBObjectStore.prototype;
    const window_ = window as unknown as { full: boolean };
    window_.full = true;
    IDBObjectStore.prototype.put = function (...given) {
      if (window_.full) throw new DOMException('full', 'QuotaExceededError');
      return put.apply(this, given);
    };
  });
  await map(page, 'Package').click();
  await page.getByRole('radio', { name: 'Linen' }).check();
  await expect(page.getByRole('alert')).toContainText('could not be saved');
  await page.getByRole('button', { name: 'Close the message' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  const asked: string[] = [];
  page.once('dialog', (dialog) => {
    asked.push(dialog.message());
    void dialog.dismiss();
  });
  await projects(page).click();
  await page.getByRole('button', { name: 'New project' }).click();
  await expect.poll(() => asked.length).toBe(1);
  await expect(title(page)).toHaveText('Signal Garden');
  expect((await shown(page)).packaging?.finish).toBe('linen');
  // The way out that the message names.
  if (!(await page.getByRole('button', { name: 'Save as a file' }).isVisible())) await projects(page).click();
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save as a file' }).click(),
  ]);
  expect(await readFile(await file.path(), 'utf8')).toContain('linen');
  // With room again, going on stores it without a question.
  await page.evaluate(() => {
    (window as unknown as { full: boolean }).full = false;
  });
  await projects(page).click();
  await page.getByRole('button', { name: 'New project' }).click();
  await expect(title(page)).toHaveText('Untitled record');
  expect(JSON.stringify((await saved(page)).projects)).toContain('linen');
});

test('keeps two windows from writing over each other', async ({ page, context }) => {
  test.slow();
  const other = await context.newPage();
  await other.goto(STUDIO);
  await other.locator('groove-frame[data-shown]').waitFor();
  await expect(other.getByRole('alert')).toContainText('so this one shows');
  expect((await saved(page)).projects).toHaveLength(2);
  await projects(other).click();
  // The one that is not open here is open there.
  const stored = other.locator('.stored .entry');
  await stored.and(other.locator(':not([aria-current])')).click();
  await expect(other.getByRole('alert')).toContainText('is open in another window');
  expect((await saved(page)).projects).toHaveLength(2);
  // Closed there, it can be opened here.
  await page.close();
  await projects(other).click();
  await stored.and(other.locator(':not([aria-current])')).click();
  await expect(other.locator('dialog')).toHaveCount(0);
  await expect(other.getByRole('alert')).toHaveCount(0);
  await other.close();
});

test('a double-click does not delete, and starts one project only', async ({ page }) => {
  await projects(page).click();
  await page.getByRole('button', { name: 'Delete Signal Garden' }).dblclick();
  await expect(page.getByRole('button', { name: 'Delete for good' })).toBeVisible();
  expect((await saved(page)).projects).toHaveLength(1);
  await page.getByRole('button', { name: /^Seven-inch single/ }).dblclick();
  await expect(title(page)).toHaveText('Seven-inch single');
  await expect(projects(page)).toBeFocused();
  expect((await saved(page)).projects).toHaveLength(2);
});

test('puts a dropped image where it is dropped', async ({ page }) => {
  const before = (await shown(page)).artwork?.front?.src;
  const drop = (target: Locator, colour: string) =>
    target.evaluate((element, fill) => {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="${fill}"/></svg>`;
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File([svg], 'dropped.svg', { type: 'image/svg+xml' }));
      const { left, top, width, height } = element.getBoundingClientRect();
      const [clientX, clientY] = [left + width / 2, top + height / 2];
      for (const type of ['dragover', 'drop'])
        element.dispatchEvent(
          new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer, clientX, clientY }),
        );
    }, colour);
  await map(page, 'Front').click();
  await drop(map(page, 'Back'), '#123456');
  await expect(page.getByRole('status')).toHaveText('Put on: Back.');
  await expect(page.getByRole('heading', { name: 'Back' })).toBeVisible();
  const now = await shown(page);
  expect(now.artwork?.front?.src).toBe(before);
  // On the product: the scene shows the front, whatever is selected.
  await page.getByRole('group', { name: 'Look at' }).getByRole('button', { name: 'Whole scene' }).click();
  await expect.poll(async () => (await shown(page)).camera?.preset).not.toBe('back');
  await page.evaluate(() => (document.querySelector('groove-frame') as GrooveframeElement).ready);
  await drop(page.locator('groove-frame'), '#654321');
  await expect(page.getByRole('status')).toHaveText('Put on: Front.');
  await expect.poll(async () => (await shown(page)).artwork?.front?.src).not.toBe(before);
});

test('shows and crops images at an address, and takes one in words', async ({ page }) => {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="#0a7"/></svg>';
  await page.route('https://pictures.example/**', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      headers: { 'access-control-allow-origin': '*' },
      body: svg,
    }),
  );
  await map(page, 'Front').click();
  await page.getByRole('button', { name: 'Use a web address' }).click();
  const address = page.getByRole('textbox', { name: 'Address of the image' });
  await address.fill('cover.png');
  await address.press('Enter');
  await expect(page.getByRole('alert')).toContainText('full address');
  await address.fill('https://pictures.example/cover.svg');
  await address.press('Enter');
  await expect(map(page, 'Front').locator('img')).toHaveAttribute(
    'src',
    'https://pictures.example/cover.svg',
  );
  await page.getByRole('button', { name: 'Crop on the stage' }).click();
  await expect(page.getByRole('group', { name: 'Front, flat' })).toBeFocused();
  // An image written into a configuration becomes one of the project's own.
  await projects(page).click();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Open a file' }).click(),
  ]);
  const text = JSON.stringify({
    artwork: { front: { src: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}` } },
  });
  await chooser.setFiles({ name: 'own.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await expect(page.getByRole('status')).toHaveText('Opened.');
  await expect(map(page, 'Front').locator('img')).toHaveAttribute('src', /^blob:/);
  expect(JSON.stringify((await saved(page)).projects)).not.toContain('data:');
  // One that cannot be read is left out, and the rest opens.
  await projects(page).click();
  const [second] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Open a file' }).click(),
  ]);
  const broken = {
    size: 7,
    artwork: {
      front: { src: 'data:image/png;base64,AAAA' },
      back: { src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` },
    },
  };
  await second.setFiles({
    name: 'half.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(broken)),
  });
  await expect(page.getByRole('alert')).toContainText('Opened without an image');
  await expect(map(page, 'Front').locator('img')).toHaveCount(0);
  await expect(map(page, 'Back').locator('img')).toHaveAttribute('src', /^blob:/);
  expect((await shown(page)).size).toBe(7);
});

for (const moment of ['it is read', 'the list is read'] as const)
  test(`a project that was given up while ${moment} opens at the second try`, async ({ page }) => {
    await projects(page).click();
    await page.getByRole('button', { name: 'New project' }).click();
    await expect(title(page)).toHaveText('Untitled record');
    await expect(page.locator('dialog')).toHaveCount(0);
    // After this, its images are still known to the page, so reading the project is what has to take long.
    await page.evaluate(() => {
      const late = window as unknown as Record<'list' | 'project', { asked: boolean; go: () => void }>;
      // The answer to the first request arrives when the test says so.
      const slow = (request: IDBRequest, name: 'list' | 'project') => {
        if (late[name]) return request;
        const { promise, resolve } = Promise.withResolvers<void>();
        late[name] = { asked: true, go: resolve };
        const { addEventListener } = request;
        request.addEventListener = (type: string, listener: EventListener) =>
          addEventListener.call(
            request,
            type,
            (event) => void promise.then(() => listener.call(request, event)),
          );
        return request;
      };
      const { get } = IDBObjectStore.prototype;
      IDBObjectStore.prototype.get = function (key) {
        const request = get.call(this, key);
        return this.name === 'projects' ? slow(request, 'project') : request;
      };
      const { getAll } = IDBIndex.prototype;
      IDBIndex.prototype.getAll = function (...range) {
        return slow(getAll.apply(this, range), 'list');
      };
    });
    const asked = (name: string) =>
      page.waitForFunction((name) => (window as unknown as Record<string, unknown>)[name], name);
    const go = (name: string) =>
      page.evaluate((name) => (window as unknown as Record<string, { go: () => void }>)[name]?.go(), name);
    const entry = page.locator('.stored .entry:not([aria-current])');
    await projects(page).click();
    await entry.click();
    await expect(page.locator('dialog')).toHaveAttribute('aria-busy', 'true');
    await asked('list');
    if (moment === 'it is read') {
      await go('list');
      await asked('project');
    }
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog')).toHaveCount(0);
    await go('list');
    await projects(page).click();
    await entry.click();
    if (moment === 'the list is read') {
      // Only the second try asks for the project.
      await asked('project');
      await go('project');
    }
    await expect(title(page)).toHaveText('Signal Garden');
    await go('project');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(title(page)).toHaveText('Signal Garden');
  });

test('moves a scale of ratios by keys all the way', async ({ page }) => {
  await map(page, 'Front').click();
  const size = page.getByRole('slider', { name: 'Size' });
  await size.press('Home');
  const value = field(page, 'Size, %');
  await expect(value).toHaveValue('20');
  for (let i = 0; i < 4; i++) await size.press('ArrowRight');
  await expect.poll(async () => Number(await value.inputValue())).toBeGreaterThan(21);
  for (let i = 0; i < 6; i++) await size.press('ArrowLeft');
  await expect(value).toHaveValue('20');
  // The mark that resets it goes away, and the focus stays with the value.
  await page.getByRole('button', { name: 'Reset size' }).click();
  await expect(value).toHaveValue('100');
  await expect(size).toBeFocused();
});

test('starts, copies, renames and deletes projects, and always has one open', async ({ page }) => {
  test.slow();
  await projects(page).click();
  await page.getByRole('button', { name: /^Seven-inch single/ }).click();
  await expect.poll(async () => (await shown(page)).size).toBe(7);
  await projects(page).click();
  await page.getByLabel('Name of this project').fill('My single');
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveText('My single');
  await projects(page).click();
  await page.getByRole('button', { name: 'Duplicate' }).click();
  await expect(title(page)).toHaveText('My single, copy');
  await projects(page).click();
  const stored = page.locator('.stored');
  for (const name of ['My single, copy', 'My single', 'Signal Garden']) {
    await page.getByRole('button', { name: `Delete ${name}`, exact: true }).click();
    await page.getByRole('button', { name: 'Delete for good' }).click();
    await expect(stored.getByText(name, { exact: true })).toHaveCount(0);
  }
  await expect(page.getByLabel('Name of this project')).toHaveValue('Untitled record');
  await page.keyboard.press('Escape');
  await expect(title(page)).toHaveText('Untitled record');
  const left = await saved(page);
  expect(left.projects).toHaveLength(1);
  // Images of deleted projects do not stay behind.
  expect(left.images).toBe(0);
});

test('puts a movement on the timeline and changes it there', async ({ page }) => {
  await map(page, 'Motion').click();
  await page.getByRole('button', { name: 'Turntable' }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  const clip = page.getByRole('button', { name: /^Turn from/ });
  await clip.focus();
  await page.keyboard.press('Shift+ArrowLeft');
  await expect.poll(async () => (await shown(page)).animation?.clips?.[0]?.duration).toBe(11.9);
  await clip.click();
  await expect(page.getByRole('heading', { name: 'Clip: turn' })).toBeVisible();
  await page.getByRole('slider', { name: 'Playhead' }).fill('6');
  await expect(page.getByText('6.00 / 12.00 s')).toBeVisible();
  // Where a single part is edited nothing moves.
  await map(page, 'Light').click();
  await expect.poll(async () => (await shown(page)).animation?.duration).toBe(0);
});

test('saves a picture of the chosen size and code without private addresses', async ({ page }) => {
  await map(page, 'Export').click();
  await page.getByLabel('Shape').selectOption('Wide 16 : 9');
  await page.getByLabel('Longest side').selectOption('512 px');
  await page.getByLabel('Rendering').selectOption('Draft');
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save picture, 512 × 288' }).click(),
  ]);
  const png = await readFile(await file.path());
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([512, 288]);
  await page.getByRole('radio', { name: 'Website' }).check();
  const code = page.locator('.code code');
  await expect(code).toContainText('"src": "artwork/front.svg"');
  await expect(code).not.toContainText('asset:');
  await expect(code).not.toContainText('blob:');
  // What the page is for comes first, and says below it what is still missing.
  const copy = page.getByRole('button', { name: 'Copy code' });
  await expect(copy).toBeEnabled();
  await page.getByLabel('Where will you use it?').selectOption('In a site builder or a shop');
  await expect(copy).toBeDisabled();
  await expect(copy).toHaveAccessibleDescription(/^First say where your images are/);
  await page.getByLabel('Folder with your images').fill('https://example.com/art');
  await expect(copy).toBeEnabled();
  await expect(code).toContainText(/<iframe src="https:\/\/[^"]+\/v1\/embed\.html/);
  // An address that would lead back to the studio is refused.
  await page.getByText('Advanced', { exact: true }).click();
  await page.getByLabel('Address of the viewer').fill('viewer');
  await expect(page.getByText('The viewer needs its full address too')).toBeVisible();
  await expect(copy).toBeDisabled();
});

/**
 * How far the stage is from a picture, as the mean difference of a colour from 0 to 255: as it is, and moved by a 256th to each
 * side or drawn a hundredth larger or smaller, which is what a frame that is nearly right would give.
 */
const compare = async (page: Page, picture: Buffer) => {
  const [same = Number.NaN, ...wrong] = await page.evaluate(async (saved) => {
    const stage = document.querySelector('groove-frame') as GrooveframeElement;
    const drawn = stage.shadowRoot?.querySelector('canvas') as HTMLCanvasElement;
    // The pixels themselves, because a photograph of the page would be cut at whole pixels. They have to fill the frame.
    const [inner, outer] = [drawn.getBoundingClientRect(), stage.getBoundingClientRect()];
    for (const side of ['left', 'top', 'width', 'height'] as const)
      if (Math.abs(inner[side] - outer[side]) > 0.5) throw new Error('the picture does not fill the frame');
    const picture = await createImageBitmap(await (await fetch(`data:image/png;base64,${saved}`)).blob());
    const read = (image: CanvasImageSource, right = 0, down = 0, scale = 1) => {
      const canvas = new OffscreenCanvas(256, 256);
      const context = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D;
      context.imageSmoothingQuality = 'high';
      const edge = 128 * (1 - scale);
      context.drawImage(image, right + edge, down + edge, 256 * scale, 256 * scale);
      return context.getImageData(16, 16, 224, 224).data;
    };
    const shown = read(drawn);
    return (
      [[], [1], [-1], [0, 1], [0, -1], [0, 0, 1.01], [0, 0, 0.99]] as [number?, number?, number?][]
    ).map((change) => {
      const other = read(picture, ...change);
      return shown.reduce((sum, value, i) => sum + Math.abs(value - (other[i] as number)), 0) / shown.length;
    });
  }, picture.toString('base64'));
  return { same, nearly: Math.min(...wrong) };
};
const savePicture = async (page: Page) => {
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /^Save picture/ }).click(),
  ]);
  return readFile(await file.path());
};
/** Exactly that: any small move or change of size would be further from it. */
const isShown = async (page: Page, picture: Buffer) => {
  let found = { same: Number.NaN, nearly: Number.NaN };
  // The last picture on the stage may still be on its way.
  await expect
    .poll(async () => {
      found = await compare(page, picture);
      return found.same < 4 && found.same < found.nearly;
    })
    .toBe(true)
    .finally(() =>
      test.info().annotations.push({
        type: 'difference',
        description: `${found.same.toFixed(2)}, nearly right: ${found.nearly.toFixed(2)}`,
      }),
    );
};
/** The stage has the proportions of the picture, and shows the same in them. */
const isFramed = async (page: Page, picture: Buffer) => {
  const stage = page.locator('groove-frame');
  const box = await stage.boundingBox();
  if (!box) throw new Error('there is no stage');
  const ratio = picture.readUInt32BE(16) / picture.readUInt32BE(20);
  expect(Math.abs(box.width - box.height * ratio)).toBeLessThan(1);
  await expect(stage).toBeInViewport({ ratio: 1 });
  await stage.evaluate((element) => (element as GrooveframeElement).ready);
  await isShown(page, picture);
};

test('frames on the stage exactly what is saved, in every shape', async ({ page }) => {
  // Five pictures, drawn by a processor.
  test.setTimeout(5 * test.info().timeout);
  await map(page, 'Export').click();
  await page.getByLabel('Longest side').selectOption('512 px');
  await page.getByLabel('Rendering').selectOption('Draft');
  for (const shape of ['Square', 'Portrait 4 : 5', 'Upright 9 : 16', 'Landscape 3 : 2', 'Wide 16 : 9']) {
    await page.getByLabel('Shape').selectOption(shape);
    await isFramed(page, await savePicture(page));
  }
  // Anything else than a picture or a film has no frame.
  await page.getByRole('radio', { name: 'Website' }).check();
  await expect(page.locator('.stage.framed')).toHaveCount(0);
});

test('saves the product as it was turned in the frame', async ({ page }) => {
  test.slow();
  await map(page, 'Export').click();
  await page.getByLabel('Longest side').selectOption('512 px');
  await page.getByLabel('Rendering').selectOption('Draft');
  // What is changed while a picture is being made counts for the next one, and does not stop this one.
  const clear = page.getByRole('switch', { name: 'Transparent' });
  // A small picture may take less time than a look at the page from here, so the page itself makes the change at once.
  const changed = clear.evaluate(
    (button) =>
      new Promise<void>((done) => {
        const making = new MutationObserver(() => {
          if (![...document.querySelectorAll('button')].some((each) => each.textContent === 'Stop')) return;
          making.disconnect();
          (button as HTMLElement).click();
          done();
        });
        making.observe(document.body, { childList: true, subtree: true, characterData: true });
      }),
  );
  const straight = await savePicture(page);
  await changed;
  await expect(clear).toBeChecked();
  await clear.uncheck();
  const more = page.getByRole('button', { name: 'Buttons to turn and zoom' });
  if (await more.isVisible()) await more.click();
  await page.getByRole('button', { name: 'Turn left' }).click();
  await isFramed(page, await savePicture(page));
  expect((await compare(page, straight)).same).toBeGreaterThan(8);
});

test('frames a film as it begins, and does not let it be turned', async ({ page }) => {
  test.slow();
  await map(page, 'Motion').click();
  await page.getByRole('button', { name: 'Turntable' }).click();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await map(page, 'Export').click();
  // Turned by hand for a picture. A film starts from the scene's own view, and the stage goes back to that.
  const stage = page.locator('groove-frame');
  await stage.evaluate((element) => (element as GrooveframeElement).turnTo(40));
  await page.getByRole('radio', { name: 'Video' }).check();
  await page.getByLabel('Shape').selectOption('Upright 9 : 16');
  await page.getByRole('slider', { name: 'Playhead' }).fill('0');
  await expect(page.getByRole('button', { name: 'Turn left' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Buttons to turn and zoom' })).toHaveCount(0);
  const first = await stage.evaluate(async (element) => {
    const film = (element as GrooveframeElement).sequence({ width: 288, height: 512, fps: 1, samples: 8 });
    const { value } = await film.next();
    const address = value?.canvas.toDataURL('image/png') ?? '';
    await film.return(undefined);
    return address.split(',')[1] ?? '';
  });
  const picture = Buffer.from(first, 'base64');
  await isShown(page, picture);
});

test('keeps every control beside the product, at every size', async ({ page }) => {
  for (const [width, height] of [
    [390, 844],
    [820, 1180],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    for (const part of ['Front', 'View']) {
      await map(page, part).click();
      const covering = await page.evaluate(() => {
        const stage = document.querySelector('groove-frame') as GrooveframeElement;
        const box = stage.getBoundingClientRect();
        return [...document.querySelectorAll('button, input, select, a')]
          .map((control) => control.getBoundingClientRect())
          .filter(
            ({ left, right, top, bottom, width }) =>
              width && left < box.right && right > box.left && top < box.bottom && bottom > box.top,
          ).length;
      });
      expect(covering, `${part} at ${width}`).toBe(0);
    }
  }
});

test('saves a film, and says before what it will be', async ({ page, browserName }) => {
  // Drawn by a processor, each picture takes ten seconds on an idle machine and forty on a busy one.
  test.setTimeout(5 * test.info().timeout);
  await map(page, 'Motion').click();
  await page.getByRole('button', { name: 'Record at 33⅓' }).click();
  // Two pictures are enough here.
  await field(page, 'Length, s').fill('0.1');
  await field(page, 'Length, s').press('Enter');
  await map(page, 'Export').click();
  const kind = (name: string) => page.getByRole('radio', { name, exact: true }).check();
  await kind('Video');
  const film = page.getByRole('group', { name: 'Video' });
  await film.getByLabel('Shape').selectOption({ value: '16:9' });
  await film.getByLabel('Longest side').selectOption('720 px');
  await film.getByLabel('Frame rate').selectOption('24 a second');
  const clear = film.getByRole('switch', { name: 'Transparent' });
  await expect(clear).toBeDisabled();
  await film.getByLabel('Format').selectOption('Pictures in a ZIP');
  await expect(film.getByRole('button', { name: 'Save 2 pictures' })).toBeEnabled();
  // The switch of the picture has no say in it, and what was chosen here is still there afterwards.
  await kind('Picture');
  await page.getByRole('group', { name: 'Picture' }).getByRole('switch', { name: 'Transparent' }).check();
  await kind('Video');
  await expect(film.getByLabel('Format')).toHaveValue('pictures');
  await expect(clear).not.toBeChecked();
  await film.getByLabel('Format').selectOption('WebM');
  const save = film.getByRole('button', { name: 'Save video, 0.1 s' });
  if (browserName !== 'chromium') return;
  const [file] = await Promise.all([page.waitForEvent('download'), save.click()]);
  expect(file.suggestedFilename()).toMatch(/\.webm$/);
  // The mark at the start of every WebM file.
  expect((await readFile(await file.path())).readUInt32BE(0)).toBe(0x1a45dfa3);
});

for (const [name, viewport] of [
  ['on a desk', { width: 780, height: 500 }],
  ['on a phone', { width: 390, height: 700 }],
] as const)
  test(`has no findings in an automatic accessibility check, ${name}`, async ({ page }) => {
    test.slow();
    await page.setViewportSize(viewport);
    const check = async (where: string) => {
      const { violations } = await new AxeBuilder({ page }).withTags(RULES).analyze();
      expect(
        violations.map(({ id, nodes }) => `${where}, ${id}: ${nodes.map((node) => node.html).join(' ')}`),
      ).toEqual([]);
    };
    for (const part of [
      'Front',
      'Record',
      'Package',
      'Inner',
      'Stickers',
      'Light',
      'View',
      'Motion',
      'Export',
    ]) {
      await map(page, part).click();
      if (part === 'Stickers') await page.getByRole('button', { name: 'Add a sticker' }).click();
      if (part === 'Motion') await page.getByRole('button', { name: 'Turntable' }).click();
      await check(part);
      if (part === 'Export') {
        const kind = (name: string) => page.getByRole('radio', { name, exact: true }).check();
        await kind('Video');
        await check('Video');
        await kind('Website');
        await page.getByText('Advanced', { exact: true }).click();
        await page.getByLabel('Where will you use it?').selectOption('In a site builder or a shop');
        await check('Website');
      }
    }
    // What this package cannot show, and then a gatefold that is shown open.
    await map(page, 'Package').click();
    await page.getByRole('radio', { name: 'None', exact: true }).check();
    await map(page, 'View').click();
    await check('View without a package');
    await map(page, 'Motion').click();
    await check('Motion without a package');
    await map(page, 'Package').click();
    await page.getByRole('radio', { name: 'Gatefold' }).check();
    await check('Gatefold');
    await map(page, 'Front').click();
    await page.getByRole('button', { name: 'Crop on the stage' }).click();
    await check('Crop');
    await projects(page).click();
    await check('Projects');
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(wide).toBeLessThanOrEqual(0);
  });

test('leaves room for the settings in a low or strongly zoomed window', async ({ page }) => {
  for (const [width, height] of [
    [320, 256],
    [960, 540],
  ] as const) {
    await page.setViewportSize({ width, height });
    await map(page, 'Package').click();
    await page.getByRole('radio', { name: 'Gatefold' }).check();
    await map(page, 'View').click();
    const settings = await page.getByRole('region', { name: 'View', exact: true }).boundingBox();
    expect(settings?.height).toBeGreaterThan(300);
    const turn = field(page, 'Turn, °');
    await turn.fill('12');
    await turn.press('Enter');
    await expect.poll(async () => (await shown(page)).pose?.yaw).toBe(12);
    // The stage stays in view, and nothing has to be scrolled sideways.
    await expect(page.locator('groove-frame')).toBeInViewport({ ratio: 0.9 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(
      0,
    );
    // Two switches on a low stage: neither lies on the other.
    await map(page, 'Front').click();
    const more = page.getByRole('button', { name: 'Buttons to turn and zoom' });
    // Once opened they stay, also in a window of another size.
    if ((await more.isVisible()) && (await more.getAttribute('aria-expanded')) === 'false')
      await more.click();
    await page.getByRole('button', { name: 'Tilt up' }).click();
    const [back, views] = [page.getByRole('button', { name: 'Turn back' }), page.locator('.views')];
    const [one, other] = [await back.boundingBox(), await views.boundingBox()];
    if (!one || !other) throw new Error('a switch is missing');
    const beside = one.x + one.width <= other.x || other.x + other.width <= one.x;
    expect(beside || one.y + one.height <= other.y || other.y + other.height <= one.y).toBe(true);
    await back.click();
    await map(page, 'Motion').click();
    const timeline = page.getByRole('region', { name: 'Timeline' });
    await expect(timeline).toBeVisible();
    // The clips are folded away at first where there is little room.
    const clips = page.getByRole('button', { name: 'Timeline of clips' });
    if ((await clips.getAttribute('aria-expanded')) === 'false') await clips.click();
    expect((await timeline.boundingBox())?.height).toBeGreaterThan(90);
    const { violations } = await new AxeBuilder({ page }).withTags(RULES).analyze();
    expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)).toEqual([]);
  }
});

test('shows the clips whole in a low window, also the first one', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 540 });
  await map(page, 'Motion').click();
  const timeline = page.getByRole('region', { name: 'Timeline' });
  await expect(timeline.getByText('Nothing moves yet')).toBeInViewport({ ratio: 1 });
  const before = (await timeline.boundingBox())?.height ?? 0;
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(timeline.getByRole('button', { name: /, starts at / })).toBeInViewport({ ratio: 1 });
  await expect(timeline.getByRole('slider', { name: 'Playhead' })).toBeInViewport({ ratio: 1 });
  // The empty timeline has kept the place of the first line, so only the clip is new.
  const line = (await timeline.locator('.lane').last().boundingBox())?.height ?? 0;
  expect(((await timeline.boundingBox())?.height ?? 0) - before).toBeLessThanOrEqual(line + 6);
});

test('says what is wrong with a value, and keeps the focus with what was done', async ({ page }) => {
  await map(page, 'View').click();
  const tilt = field(page, 'Tilt, °');
  await tilt.fill('400');
  await tilt.press('Enter');
  await expect(page.getByRole('status')).toHaveText(/^Tilt is a number from -\d+ to \d+ °\.$/);
  // The same mistake again is said again: with new content, not with what still stands there.
  const words = page.getByRole('status').locator('span');
  const first = await words.elementHandle();
  await tilt.fill('much');
  await tilt.press('Enter');
  await expect.poll(() => first?.evaluate((node) => node.isConnected)).toBe(false);
  await expect(words).toContainText('Tilt is a number');
  // Turning the view by buttons, and back.
  const more = page.getByRole('button', { name: 'Buttons to turn and zoom' });
  if (await more.isVisible()) await more.click();
  await page.getByRole('button', { name: 'Tilt up' }).click();
  await page.getByRole('button', { name: 'Turn back' }).click();
  await expect(page.getByRole('heading', { name: 'View', exact: true })).toBeFocused();
  // A sticker that moves takes the focus along.
  await map(page, 'Package').click();
  for (let i = 0; i < 3; i++) {
    await page.getByRole('button', { name: /^Stickers/ }).click();
    await page.getByRole('button', { name: 'Add a sticker' }).click();
  }
  await page.getByRole('button', { name: /^Stickers/ }).click();
  const names = async () => (await shown(page)).stickers.map(({ name }) => name);
  // Each one has a place of its own, or the second would hide behind the first.
  const places = (await shown(page)).stickers.map(({ x, y }) => `${x} ${y}`);
  expect(new Set(places).size).toBe(places.length);
  const before = await names();
  const last = before.length;
  await page.getByRole('button', { name: `Move ${before.at(-1)} earlier` }).click();
  await expect(page.getByRole('button', { name: `Move ${before.at(-1)} earlier` })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toHaveText(`${before.at(-1)} is now ${last - 2} of ${last}.`);
  await expect.poll(names).toEqual([...before.slice(0, -3), before.at(-1), ...before.slice(-3, -1)]);
  // Leaving the crop view leads back to the button that opened it.
  await map(page, 'Front').click();
  await page.getByRole('button', { name: 'Crop on the stage' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: 'Crop on the stage' })).toBeFocused();
});
