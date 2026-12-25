import AxeBuilder from '@axe-core/playwright';
import type * as Viewer from '@grooveframe/viewer';
import { expect, test } from '@playwright/test';

const RULES = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

test('has no findings in an automatic accessibility check, in every mode', async ({ page }) => {
  await page.goto('/');
  await page.locator('html[data-loaded]').waitFor({ timeout: 15_000 });
  await page.evaluate(() => {
    (document.querySelector('main') as HTMLElement).insertAdjacentHTML(
      'beforeend',
      `<groove-frame alt="A record to turn" controls="always" animation="turntable" paused></groove-frame>
       <groove-frame alt="A plain picture of a record" interaction="none" controls="none"></groove-frame>
       <groove-frame controls="full"></groove-frame>
       <groove-frame alt="Not found" src="none/none.json"><p>The record cannot be shown.</p></groove-frame>`,
    );
    const all = [...document.querySelectorAll('groove-frame')] as Viewer.GrooveframeElement[];
    return Promise.all(all.slice(0, 3).map((element) => element.ready));
  });
  const { violations } = await new AxeBuilder({ page }).withTags(RULES).analyze();
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.html).join(' ')}`)).toEqual([]);
});

test('can be reached and left with the keyboard, in a sensible order', async ({ page }) => {
  await page.goto('/');
  await page.locator('html[data-loaded]').waitFor({ timeout: 15_000 });
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<groove-frame alt="Record" animation="turntable" paused></groove-frame><button id="after">After</button>',
    );
    return (document.querySelector('groove-frame') as Viewer.GrooveframeElement).ready;
  });
  const focused = () =>
    page.evaluate(() => {
      const outer = document.activeElement;
      return (outer?.shadowRoot?.activeElement ?? outer)?.getAttribute('aria-label') ?? outer?.id;
    });
  await page.locator('groove-frame').getByRole('group', { name: 'Record' }).focus();
  const order = [await focused()];
  for (let i = 0; i < 7; i++) {
    // Safari moves between buttons with Option and Tab unless the visitor has changed a setting.
    await page.keyboard.press(test.info().project.name === 'webkit' ? 'Alt+Tab' : 'Tab');
    order.push(await focused());
  }
  expect(order).toEqual([
    'Record',
    'Play animation',
    'Turn left',
    'Turn right',
    'Tilt up',
    'Tilt down',
    'Reset view',
    'after',
  ]);
});

test('can be turned, tilted and zoomed with single clicks', async ({ page }) => {
  await page.goto('/');
  await page.locator('html[data-loaded]').waitFor({ timeout: 15_000 });
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<groove-frame alt="Record" controls="full" style="width: 200px"></groove-frame>',
    );
    const element = document.querySelector('groove-frame') as Viewer.GrooveframeElement;
    element.addEventListener('grooveframe:view', ({ detail }) => {
      element.dataset['view'] = [detail.yaw, detail.pitch, detail.zoom.toFixed(2)].join(' ');
    });
    return element.ready;
  });
  const record = page.locator('groove-frame');
  for (const [name, view] of [
    ['Turn right', '30 0 1.00'],
    ['Tilt up', '30 -15 1.00'],
    ['Tilt down', '30 0 1.00'],
    ['Zoom in', '30 0 1.20'],
    ['Zoom in', '30 0 1.44'],
    ['Zoom out', '30 0 1.20'],
    ['Reset view', '0 0 1.00'],
  ] as const) {
    const button = record.getByRole('button', { name, exact: true });
    // Even a small record keeps every button inside its frame.
    const [frame, box] = [await record.boundingBox(), await button.boundingBox()];
    expect(box && frame && box.x >= frame.x && box.x + box.width <= frame.x + frame.width).toBe(true);
    await button.click();
    await expect(record).toHaveAttribute('data-view', view);
  }
});
