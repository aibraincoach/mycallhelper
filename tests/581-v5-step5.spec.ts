import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { MY_CALLS, seedSettings, waitForHydration } from "./helpers";

test.use({ allowedConsoleErrors: [/status of 404/] });

const person = { name: "Sarah", phone: "416-555-0123", email: "sarah@example.com", personFirstName: "Pat" };
const edit = "/?mode=edit";

async function helperRecord(page: Page) {
  return page.evaluate(() => (window as any).__myCallHelperDb.getHelper());
}

async function seedPerson(page: Page) {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async person => {
    const db = (window as any).__myCallHelperDb;
    await db.setHelper(person);
    await db.putCall({ id: "step5-saved", title: "A call", startTime: new Date().toISOString(), length: 30, fullText: "Hello", about: ["Hello"], notes: [], verdict: "ok", reasons: [], todoStates: {}, falseAlarm: false, hungUp: false });
  }, person);
}

async function editWithEmailsOn(page: Page) {
  await page.evaluate(() => { (window as any).__mchHelperEmailLive = true; });
  if (new URL(page.url()).searchParams.get("mode") === "edit") {
    await page.getByTestId("welcome-not-now").click();
  }
  await expect(page).toHaveURL(/\/my-calls$/);
  await page.getByTestId("top-bar-help").click();
  await page.getByTestId("help-try-person").click();
  await expect(page.getByLabel("Their email", { exact: true })).toBeVisible();
}

test.describe("V5 helper form with emails off", () => {
  test.use({ helperEmailLive: false });

  for (const action of ["change", "remove", "missing-name"] as const) {
    test(`${action} preserves the exact intended data when emails come back`, async ({ page }) => {
      await seedPerson(page);
      await page.goto(edit);
      await expect(page.getByLabel("Their name")).toHaveValue(person.name);
      await expect(page.getByLabel("Their email", { exact: false })).toHaveCount(0);
      await expect(page.getByLabel("Your first name", { exact: false })).toHaveCount(0);
      await expect(page.getByText("If a call sounds like a scam, I'll remind you to call this person. I can't email them for you yet.")).toBeVisible();
      await page.getByLabel("Their name").fill(action === "change" ? "Jordan" : "");
      if (action !== "missing-name") await page.getByLabel("Their phone number (optional)").fill(action === "change" ? "416-555-0124" : "");
      await page.getByTestId("welcome-save").click();
      if (action === "missing-name") {
        await expect(page.getByTestId("name-error")).toHaveText("Please add their name.");
        expect(await helperRecord(page)).toEqual(person);
      } else {
        await expect(page).toHaveURL(/\/my-calls$/);
        expect(await helperRecord(page)).toEqual(action === "remove" ? undefined : { ...person, name: "Jordan", phone: "416-555-0124" });
      }
      await editWithEmailsOn(page);
      await expect(page.getByLabel("Their email", { exact: true })).toHaveValue(action === "remove" ? "" : person.email);
      await expect(page.getByLabel("Your first name (optional)")).toHaveValue(action === "remove" ? "" : person.personFirstName);
    });
  }

  for (const fields of ["neither", "name", "phone", "both"] as const) {
    test(`unreadable old helper: ${fields} visible fields, then emails on`, async ({ page }) => {
      await seedPerson(page);
      await page.addInitScript(() => {
        (window as any).__failHelperGet = true;
        const get = IDBObjectStore.prototype.get;
        IDBObjectStore.prototype.get = function (query) {
          if ((window as any).__failHelperGet && this.name === "helper") throw new DOMException("Forced helper read failure", "UnknownError");
          return get.call(this, query);
        };
      });
      await page.goto(edit);
      await expect(page.getByTestId("helper-unreadable")).toBeVisible();
      await expect(page.getByLabel("Their email", { exact: false })).toHaveCount(0);
      if (fields === "name" || fields === "both") await page.getByLabel("Their name").fill("Jordan");
      if (fields === "phone" || fields === "both") await page.getByLabel("Their phone number", { exact: true }).fill("416-555-0124");
      await expect(page.getByLabel("Their phone number", { exact: true })).toBeVisible();
      const raw = () => page.evaluate(async()=>new Promise<unknown>((resolve,reject)=>{const open=indexedDB.open("mycallhelper");open.onsuccess=()=>{const db=open.result;const request=db.transaction("helper").objectStore("helper").getAll();request.onsuccess=()=>{resolve(request.result);db.close();};request.onerror=()=>{reject(request.error);db.close();};};open.onerror=()=>reject(open.error);}));
      const original=await raw();
      await page.getByRole("button", { name: "Save" }).click();
      if (fields !== "both") {
        if (fields !== "name") await expect(page.getByTestId("name-error")).toHaveText("Please type their name.");
        if (fields !== "phone") await expect(page.getByTestId("phone-error")).toHaveText("Please type their phone number.");
        await expect(page.getByLabel(fields === "name" ? "Their phone number" : "Their name", { exact:true })).toBeFocused();
        expect(await raw()).toEqual(original);
      }
      if (fields === "both") await expect(page).toHaveURL(/\/my-calls$/);
      else await expect(page.getByTestId("helper-unreadable")).toBeVisible();
      await page.evaluate(() => { (window as any).__failHelperGet = false; });
      expect(await helperRecord(page)).toEqual(fields === "both" ? { name: "Jordan", phone: "416-555-0124", email: "" } : person);
      await editWithEmailsOn(page);
      await expect(page.getByLabel("Their email", { exact: true })).toHaveValue(fields === "both" ? "" : person.email);
      await expect(page.getByLabel("Your first name (optional)")).toHaveValue(fields === "both" ? "" : person.personFirstName);
    });
  }
});

for (const size of [{ width: 390, height: 844, step: 0 }, { width: 1366, height: 768, step: 0 }, { width: 320, height: 568, step: 4 }, { width: 320, height: 568, step: 3 }, { width: 390, height: 844, step: 4 }]) {
  test(`V5 Help, Text size, form and error screens fit at ${size.width}/${100 + 25 * size.step}%`, async ({ page }, info) => {
    await page.setViewportSize(size);
    await seedSettings(page, { textStep: size.step, contrast: "normal" });
    await page.goto("/help#person");
    await expect(page.getByRole("heading", { level: 1, name: "Help" })).toBeVisible();
    await expect(page.getByTestId("help-q-person")).toHaveAttribute("aria-expanded", "true");
    expect((await page.getByTestId("help-screen").boundingBox())!.width).toBeLessThanOrEqual(640);
    await expect(page.getByTestId("help-cta-person")).toHaveAttribute("href", edit);
    await expect(page.getByTestId("help-try-person")).toHaveAttribute("href", edit);
    await expect(page.getByTestId("help-try-sample")).toHaveAttribute("href", "/demo");
    const photo = async (name: string) => {
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(size.width);
      await page.screenshot({ path: info.outputPath(`${name}-${size.width}x${size.height}-${100 + 25 * size.step}.png`), animations: "disabled" });
    };
    await photo("help");
    await page.getByTestId("text-size-trigger").click();
    await expect(page.getByRole("dialog", { name: "Text size" })).toBeVisible();
    await expect(page.getByText("This is how big the words will be.")).toBeVisible();
    await expect(page.getByTestId("text-size-value")).toHaveText(`Size ${size.step + 1} of 5`);
    if (size.step === 0 || size.step === 4) {
      const extreme = page.getByRole("button", { name: size.step === 0 ? "Smaller" : "Bigger", exact: true });
      await extreme.click();
      await expect(page.getByTestId("text-size-limit")).toHaveText(size.step === 0 ? "This is the smallest size." : "This is the largest size.");
    }
    const stepper = page.getByRole("group", { name: "Text size" });
    await expect(stepper).toHaveAttribute("data-stacked", size.step >= 3 && size.width < 400 ? "true" : "false");
    if (size.step >= 3 && size.width < 400) {
      const bigger = (await page.getByRole("button", { name: "Bigger", exact: true }).boundingBox())!;
      const smaller = (await page.getByRole("button", { name: "Smaller", exact: true }).boundingBox())!;
      expect(smaller.y - bigger.y - bigger.height).toBeCloseTo(16, 0);
      expect(smaller.width).toBeCloseTo(bigger.width, 0);
      await expect(stepper.getByRole("button").first()).toHaveText("Bigger");
    }
    for (const label of ["Smaller", "Bigger"]) {
      const metrics = await page.getByRole("button", { name: label, exact: true }).evaluate(button => {
        const rect = button.getBoundingClientRect();
        const range = document.createRange(); range.selectNodeContents(button);
        const words = range.getBoundingClientRect();
        const style = getComputedStyle(button);
        return { width: rect.width, words: words.width, contentWidth: rect.width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - parseFloat(style.borderLeftWidth) - parseFloat(style.borderRightWidth), scrollWidth: button.scrollWidth, clientWidth: button.clientWidth };
      });
      console.log("Text size button", size.width, size.step, label, metrics);
      expect(metrics.words).toBeLessThanOrEqual(metrics.contentWidth + 1);
      expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
    }
    await photo("text-size");
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await expect(page.getByRole("dialog")).not.toBeVisible();
    await page.goto(edit);
    await expect(page.getByTestId("helper-form")).toBeVisible();
    expect(await page.getByTestId("helper-form").locator("input").evaluateAll(els => els.map(el => el.getAttribute("name")))).toEqual(["name", "phone", "email", "personFirstName"]);
    await expect(page.getByTestId("welcome-not-now")).toHaveText("Cancel");
    await photo("helper-form");
    await page.goto("/problem?kind=b");
    await expect(page.getByTestId("problem-try-again")).toHaveAttribute("data-v5-button", "main");
    await photo("problem");
    await page.goto("/page-that-does-not-exist");
    await expect(page.getByTestId("not-found-go")).toHaveAttribute("data-v5-button", "main");
    await photo("not-found");
  });
}

for (const screen of ["help", "problem", "not-found", "call-not-found", "helper-form", "text-size"] as const) {
  test(`V5 ${screen} shows a working More below cue when large text overflows`, async ({ page }, info) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    const route = screen === "problem" ? "/problem?kind=b" : screen === "not-found" ? "/page-that-does-not-exist"
      : screen === "call-not-found" ? "/call?id=missing-v5-test" : screen === "helper-form" ? edit : "/help";
    await page.goto(route);
    await waitForHydration(page);
    if (screen === "text-size") await page.getByTestId("text-size-trigger").click();
    const scope = screen === "text-size" ? page.getByTestId("readability-controls") : page.locator('main.page');
    const scroller = screen === "text-size" ? '[data-testid="display-scroll"]' : screen === "problem" ? '[data-testid="problem-scroll"]' : screen === "call-not-found" ? '[data-testid="call-not-found-scroll"]' : null;
    await page.evaluate(() => document.fonts.ready);
    const cue = (screen === "text-size" ? scope : page).getByTestId("more-below").filter({ visible: true });
    await expect(cue).toHaveCount(1);
    await expect(cue).toHaveAttribute("data-shown", "true");
    const button = cue.locator("button");
    const rect = (await button.boundingBox())!;
    expect(rect.y).toBeGreaterThanOrEqual(0);
    expect(rect.y + rect.height).toBeLessThanOrEqual(568);
    const placement = await cue.evaluate(el => ({ mode: (el as HTMLElement).dataset.mode,
      noDockRow: (el as HTMLElement).dataset.noDockRow,
      cue: el.getBoundingClientRect().toJSON(),
      headings: [...document.querySelectorAll('h1,h2,h3,.v5-title')].filter(h => h.getClientRects().length).map(h => ({ text: h.textContent, top: h.getBoundingClientRect().top, bottom: h.getBoundingClientRect().bottom })),
      clip: getComputedStyle(document.querySelector('main.page')!).clipPath }));
    console.log('V5 cue placement', screen, JSON.stringify(placement));
    await page.screenshot({ path: info.outputPath(`${screen}-cue-320x568-200.png`), animations: 'disabled' });
    const measure = () => page.evaluate(selector => window.scrollY + (selector ? document.querySelector(selector)?.scrollTop || 0 : 0), scroller);
    const before = await measure();
    await button.click();
    await expect.poll(measure).toBeGreaterThan(before);
    await expect(cue).toHaveCount(0);
    await page.evaluate(selector => { if (selector) document.querySelector(selector)?.scrollTo(0, 0); window.scrollTo(0, 0); }, scroller);
    await expect(scope).toBeVisible();
    await expect(cue).toHaveCount(0);
  });
}
