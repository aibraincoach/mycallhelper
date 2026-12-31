import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say, settledCallPress } from "./listening-script";

test.use({ returningVisitor: false, allowedConsoleErrors: [/503|Failed to load resource/] });

test("V5 standalone text links and menu items have a 48px press area at 390x844", async ({ page }, info) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  // A direct practice link must show the start page when playback is held.
  await page.addInitScript(() => {
    const Original = window.AudioContext;
    window.AudioContext = class extends Original {
      constructor(options?: AudioContextOptions) { super(options); void super.suspend(); }
      get state(): AudioContextState { return "suspended"; }
      resume(): Promise<void> { return new Promise(() => {}); }
    } as typeof AudioContext;
  });
  const found: { screen: string; label: string; testId: string; height: number }[] = [];
  const audit = async (screen: string) => {
    await page.evaluate(() => document.fonts.ready);
    const targets = await page.evaluate(() => {
      const scopes = document.querySelector('[data-testid="listening-help-sheet"]') ? ['[data-testid="listening-help-sheet"]'] : ['[data-v5-screen]', '[data-v5-header]'];
      const selectors = scopes.flatMap(scope => [`${scope} a`, `${scope} button:not([data-v5-button])`, `${scope} [role="menuitem"]`]);
      const controls = [...new Set(document.querySelectorAll<HTMLElement>(selectors.join(',')))];
      return controls.flatMap(el => {
        const box = el.getBoundingClientRect();
        const css = getComputedStyle(el);
        if (!box.width || !box.height || css.visibility !== 'visible' || css.display === 'none' || el.closest('[aria-hidden="true"]')) return [];
        if (el.matches('[data-v5-button]')) return [];
        if (el.tagName === 'A') {
          const paragraph = el.closest('p');
          const item = el.closest('li');
          const inlineItem = item && [...item.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());
          const sentence = paragraph ?? (inlineItem ? item : null);
          if (sentence && sentence.textContent?.trim() !== el.textContent?.trim()) return [];
        }
        const label = el.getAttribute('aria-label') || el.innerText.trim();
        if (!label) return [];
        return [{ label, testId: el.dataset.testid || '', height: box.height }];
      });
    });
    found.push(...targets.map(target => ({ screen, ...target })));
  };
  await page.goto(APP);
  await waitForHydration(page);
  await audit('front');
  await page.goto(`${APP}allow-microphone`);
  await expect(page.getByTestId('allow-microphone-screen')).toBeVisible();
  await audit('microphone');
  await page.goto(`${APP}demo`);
  await expect(page.getByTestId('demo-start-screen')).toBeVisible();
  await audit('practice start');
  await page.evaluate(() => localStorage.setItem('mch.firstVisitDone', '1'));
  await page.goto(MY_CALLS);
  await expect(page.getByTestId('my-calls-screen')).toBeVisible();
  await audit('empty My calls');
  await page.evaluate(async () => {
    const db = (window as any).__myCallHelperDb;
    for (let i = 0; i < 7; i++) await db.putCall({ id: `link-audit-${i}`, title: i === 0 ? 'Practice call' : `Call ${i}`, demo: i === 0,
      startTime: new Date(Date.now() - i * 60000).toISOString(), length: 60, about: ['Hello'], notes: ['Hello'], fullText: 'Hello', verdict: i === 0 ? 'stop' : 'ok',
      checked: true, summaryFailed: false, reasons: [], todoStates: {}, falseAlarm: false, hungUp: true });
  });
  await page.reload();
  await expect(page.getByTestId('search-button')).toBeVisible();
  await audit('My calls with saved calls');
  await page.getByTestId('search-button').click();
  await expect(page.getByTestId('search-open')).toBeVisible();
  await audit('My calls search');
  await page.goto(`${APP}call?id=link-audit-0`);
  await expect(page.getByTestId('sample-add-person')).toBeVisible();
  await audit('saved practice call');
  const addLink = page.getByTestId('sample-add-person');
  await addLink.scrollIntoViewIfNeeded();
  const linkPlacement = await addLink.evaluate(el => {
    const rect = el.getBoundingClientRect();
    const overlaps = [...document.querySelectorAll('button,a')].filter(other => other !== el && other.getClientRects().length && getComputedStyle(other).visibility === 'visible').some(other => {
      const box = other.getBoundingClientRect();
      return box.top < rect.bottom && box.bottom > rect.top && box.left < rect.right && box.right > rect.left;
    });
    return { height: rect.height, overlaps };
  });
  expect(linkPlacement.height).toBeGreaterThanOrEqual(48);
  expect(linkPlacement.overlaps).toBe(false);
  await page.screenshot({ path: info.outputPath('sample-add-person-390x844-100.png'), animations: 'disabled' });
  await page.waitForTimeout(650);
  await page.getByTestId('call-more').click();
  await expect(page.getByTestId('call-menu')).toBeVisible();
  await audit('practice More menu');
  await page.evaluate(async person => (window as any).__myCallHelperDb.setHelper(person), SARAH);
  await page.goto(MY_CALLS);
  await expect(page.getByTestId('helper-line')).toContainText('Sarah');
  await audit('My calls with helper');
  await page.goto(`${APP}call?id=link-audit-1`);
  await expect(page.getByTestId('call-title')).toBeVisible();
  await audit('saved real call');
  await page.waitForTimeout(650);
  await page.getByTestId('call-more').click();
  await expect(page.getByTestId('call-menu')).toBeVisible();
  await audit('real call More menu');
  await page.evaluate(async () => {
    const db = (window as any).__myCallHelperDb;
    await db.putCall({ id: 'link-audit-failed', title: 'A call', startTime: new Date().toISOString(), length: 60,
      about: [], notes: ['Hello'], fullText: 'Hello', verdict: 'ok', checked: true, summaryFailed: true, reasons: [], todoStates: {}, falseAlarm: false, hungUp: true });
  });
  await page.goto(`${APP}call?id=link-audit-failed`);
  await expect(page.getByTestId('summary-failed')).toBeVisible();
  await audit('saved failed summary');
  let failed = false;
  await routeChecks(page, sampleReply);
  await page.route('**/api/check', async route => { if (failed) await route.fulfill({ status: 503, body: '{"ok":false,"error":"unavailable"}' }); else await route.fallback(); });
  await openScripted(page, { helper: SARAH });
  await audit('live calm');
  await page.evaluate(() => window.__myCallHelperScript!.hearing('quiet'));
  await expect(page.getByTestId('quiet-more-help')).toBeVisible();
  await audit('quiet call');
  await page.getByTestId('quiet-more-help').click();
  await expect(page.getByTestId('listening-help-sheet')).toBeVisible();
  await audit('can’t-hear sheet');
  await page.evaluate(() => window.__myCallHelperScript!.hearing('hearing'));
  await expect(page.getByTestId('listening-help-sheet')).toHaveCount(0);
  await say(page, SAMPLE_LINES[0]);
  await say(page, SAMPLE_LINES[1]);
  await expect(page.getByTestId('status-careful')).toBeVisible();
  await page.evaluate(() => window.__myCallHelperScript!.hearing('quiet'));
  await expect(page.getByTestId('not-hearing-help')).toBeVisible();
  await audit('warning with quiet call');
  await page.evaluate(() => window.__myCallHelperScript!.hearing('hearing'));
  await page.evaluate(() => window.__myCallHelperScript!.problem('c'));
  await expect(page.getByTestId('not-hearing-try-again')).toBeVisible();
  await audit('warning with connection problem');
  await page.getByTestId('not-hearing-help').click();
  await expect(page.getByTestId('listening-help-sheet')).toBeVisible();
  await audit('connection help sheet');
  await page.evaluate(() => window.__myCallHelperScript!.recovered());
  await expect(page.getByTestId('not-hearing-try-again')).toHaveCount(0);
  await expect(page.getByTestId('listening-help-sheet')).toHaveCount(0);
  failed = true;
  await say(page, 'Please tell me the account number.');
  await expect(page.getByTestId('not-checking-try-again')).toBeVisible({ timeout: 15_000 });
  await audit('warning with failed check');
  failed = false;
  await settledCallPress(page.getByTestId('not-checking-try-again'));
  await expect(page.getByTestId('not-checking-row')).toHaveCount(0);
  await say(page, SAMPLE_LINES[4]);
  await expect(page.getByTestId('status-stop')).toBeVisible();
  await audit('STOP');
  const short = found.filter(target => target.height < 47.5);
  console.log('V5 link audit', JSON.stringify({ checked: found.length, short }));
  await info.attach('all-text-link-targets', { body: JSON.stringify(found, null, 2), contentType: 'application/json' });
  // The dedicated sample action is fixed in this change; report all other
  // measured findings to the designer before changing their geometry.
  expect(found.find(target => target.testId === 'sample-add-person')?.height).toBeGreaterThanOrEqual(48);
  expect(found.filter(target => target.screen.endsWith('More menu')).length).toBeGreaterThanOrEqual(6);
  // Designer 15:43Z: these measured short targets are the open findings
  // for the separate shared press-area commit in step 5. No other target may
  // be short in the step 4 proof. These are recorded findings, not 48px passes.
  expect(short).toEqual([
    {"screen": "front", "label": "FTC report to Congress, December 2025", "testId": "", "height": 24},
    {"screen": "front", "label": "Canadian Anti-Fraud Centre, March 2026", "testId": "", "height": 24},
    {"screen": "microphone", "label": "How I use it", "testId": "", "height": 24},
    {"screen": "My calls with saved calls", "label": "Search", "testId": "search-button", "height": 30},
    {"screen": "My calls search", "label": "Close", "testId": "", "height": 30},
    {"screen": "My calls with helper", "label": "Search", "testId": "search-button", "height": 30},
    {"screen": "saved failed summary", "label": "Show everything that was said", "testId": "show-everything-said", "height": 30},
    {"screen": "quiet call", "label": "More help", "testId": "quiet-more-help", "height": 30},
    {"screen": "can’t-hear sheet", "label": "Read all help", "testId": "", "height": 26},
    {"screen": "warning with quiet call", "label": "What to do", "testId": "not-hearing-help", "height": 30},
    {"screen": "warning with connection problem", "label": "Try again", "testId": "not-hearing-try-again", "height": 30},
    {"screen": "warning with connection problem", "label": "What to do", "testId": "not-hearing-help", "height": 30},
    {"screen": "connection help sheet", "label": "Read all help", "testId": "", "height": 26},
    {"screen": "warning with failed check", "label": "Try again", "testId": "not-checking-try-again", "height": 30},
    {"screen": "STOP", "label": "This is a false alarm", "testId": "false-alarm", "height": 24},
  ]);
});
