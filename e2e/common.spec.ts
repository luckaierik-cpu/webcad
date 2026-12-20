import { expect, test } from '@playwright/test';

test('pen-test diagnostic page reports pointer events', async ({ page }) => {
  await page.goto('./pen-test/');
  await expect(page.getByRole('heading', { name: 'Test pera (diagnostika)' })).toBeVisible();
  const area = page.locator('#area');
  const box = (await area.boundingBox())!;
  await page.mouse.move(box.x + 50, box.y + 50);
  await page.mouse.move(box.x + 80, box.y + 60);
  await expect(page.locator('#live')).toContainText('pointermove');
  await expect(page.locator('#log')).toContainText('pointermove');
});
