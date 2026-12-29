import { expect, test } from './fixtures';
import { APP, seedSettings, waitForHydration } from './helpers';

test('opening a later Help answer after scrolling never clips the answer', async ({page}) => {
  await page.setViewportSize({width:320,height:568});
  await seedSettings(page,{textStep:4,contrast:'normal'});
  await page.goto(`${APP}help`);
  await waitForHydration(page);
  const question = page.getByTestId('help-q-recorded');
  await question.scrollIntoViewIfNeeded();
  const before = await page.evaluate(()=>window.scrollY);
  expect(before).toBeGreaterThan(0);
  await question.click();
  await expect(page.getByTestId('help-a-recorded')).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>getComputedStyle(document.querySelector('main.page')!).clipPath)).toBe('none');
  await expect(page.getByTestId('more-below')).toHaveAttribute('data-shown','false');
});
