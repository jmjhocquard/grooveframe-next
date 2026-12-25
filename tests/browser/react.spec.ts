import type { GrooveframeElement, GrooveframeProps } from '@grooveframe/react';
import { expect, type Page, test } from '@playwright/test';

interface Hooks {
  show(props: GrooveframeProps): void;
  seen: string[];
  elements: (GrooveframeElement | null)[];
}
declare global {
  var react: Hooks;
}

const open = async (page: Page, query = '') => {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  await page.goto(`/react.html${query}`);
  await page.locator('html[data-loaded]').waitFor({ timeout: 15_000 });
  return problems;
};
const seen = (page: Page) => page.evaluate(() => react.seen);

test('React: shows a configuration, and follows changes of content only', async ({ page }) => {
  const problems = await open(page);
  await page.evaluate(() => react.show({ config: { seed: 3, camera: { preset: 'front' } } }));
  await expect.poll(() => seen(page)).toEqual(['ready 3']);
  await expect(page.getByRole('group', { name: 'Record in React' })).toBeVisible();
  await expect(page.locator('groove-frame')).toHaveClass('cover');
  // The same content in a new object is no change.
  await page.evaluate(() => react.show({ config: { seed: 3, camera: { preset: 'front' } } }));
  await page.waitForTimeout(300);
  expect(await seen(page)).toEqual(['ready 3']);
  await page.evaluate(() => react.show({ config: { seed: 4 } }));
  await expect.poll(() => seen(page)).toEqual(['ready 3', 'ready 4']);
  expect(await page.evaluate(() => react.elements.at(-1)?.config?.seed)).toBe(4);
  expect(problems).toEqual([]);
});

test('React: takes over a page from the server without a mismatch or a default record', async ({ page }) => {
  const problems = await open(page, '?server');
  const markup = await page.locator('html').getAttribute('data-markup');
  expect(markup).toContain('<groove-frame');
  expect(markup).toContain('No picture');
  expect(markup).not.toContain('[object');
  await expect.poll(() => seen(page)).toEqual(['ready 7']);
  expect(problems).toEqual([]);
});
