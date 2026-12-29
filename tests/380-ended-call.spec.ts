import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { MY_CALLS, waitForHydration } from "./helpers";
import { fakeCounts, hear, installFakeCall, openRealListening, routeFakeCall, waitConnected } from "./73-real-path";
import { sampleReply, SAMPLE_LINES, settledCallPress } from "./listening-script";

const last = "Thanks, I will call tomorrow.";
const activeId = (page: Page) => page.evaluate(() => sessionStorage.getItem("mch.activeCall"));

async function record(page: Page, id: string) {
  return page.evaluate(async (id) => {
    const db = (window as unknown as {
      __myCallHelperDb: { getCall(id: string): Promise<{ id: string; verdict: string; fullText: string; notes: string[] } | undefined> }
    }).__myCallHelperDb;
    return db.getCall(id);
  }, id);
}

async function hangSaves(page: Page) {
  await page.evaluate(() => {
    const desc = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, "oncomplete")!;
    Object.defineProperty(IDBTransaction.prototype, "oncomplete", {
      configurable: true,
      get() { return desc.get!.call(this); },
      set(fn: ((this: IDBTransaction, event: Event) => unknown) | null) {
        desc.set!.call(this, this.mode === "readwrite" && fn ? () => {} : fn);
      },
    });
  });
}

async function startedCall(page: Page, hold: "check" | "save") {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.context().grantPermissions(["microphone"]);
  await installFakeCall(page);
  const log = await routeFakeCall(page, sampleReply);
  let held = 0;
  if (hold === "check") {
    await page.route("**/api/check", async (route) => {
      if (String(route.request().postDataJSON()?.text ?? "").includes(last)) {
        held++;
        await new Promise(() => {});
      } else await route.fallback();
    });
  }
  await openRealListening(page);
  await settledCallPress(page.getByTestId("said-it"));
  await hear(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet");
  await hear(page, SAMPLE_LINES[1]);
  await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 15_000 });
  const id = await activeId(page);
  expect(id).toBeTruthy();
  await expect.poll(async () => (await record(page, id!))?.verdict).toBe("careful");
  if (hold === "save") await hangSaves(page);
  await hear(page, last);
  if (hold === "check") await expect.poll(() => held, { timeout: 15_000 }).toBeGreaterThan(0);
  await page.getByTestId("stop-listening").click();
  await expect(page.getByTestId("after-card")).toBeVisible();
  return { id: id!, log };
}

for (const hold of ["check", "save"] as const) {
  test(`ended call with a held ${hold}: My calls Start listening starts fresh`, async ({ page }) => {
    const { id } = await startedCall(page, hold);
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.getByRole("button", { name: "Start listening" }).click();
    await expect(page).toHaveURL(/\/listening$/);
    await waitConnected(page);
    const next = await activeId(page);
    expect(next).toBeTruthy();
    expect(next).not.toBe(id);
    expect(await record(page, next!)).toMatchObject({ fullText: "", notes: [] });
    const old = await record(page, id);
    expect(old?.verdict).toBe("careful");
    expect(old?.fullText).toContain(SAMPLE_LINES[0]);
    expect(old?.fullText).toContain(SAMPLE_LINES[1]);
  });

  test(`ended call with a held ${hold}: reload never reopens the microphone`, async ({ page }) => {
    const { id, log } = await startedCall(page, hold);
    const before = log.secrets;
    await page.reload();
    await expect(page).toHaveURL(/\/allow-microphone$/, { timeout: 10_000 });
    await expect(page.getByTestId("allow-microphone-screen")).toBeVisible();
    expect(await activeId(page)).toBeNull();
    expect((await fakeCounts(page)).gum).toBe(0);
    expect((await fakeCounts(page)).pcs).toBe(0);
    expect(log.secrets).toBe(before);
    const old = await record(page, id);
    expect(old?.verdict).toBe("careful");
    expect(old?.fullText).toContain(SAMPLE_LINES[1]);
  });
}
