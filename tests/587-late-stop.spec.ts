import { expect, test } from "./fixtures";
import { installFakeCall, routeFakeCall, hear, waitConnected } from "./73-real-path";
import { SAMPLE_LINES, sampleReply, SARAH } from "./listening-script";
import { APP, waitForHydration } from "./helpers";

const LAST = SAMPLE_LINES[4];

for (const stage of ["words", "check", "save", "reload", "deleted", "changed helper", "new call"] as const) {
  test(`587 ending survives ${stage === "reload" ? "reload during check" : "Back during " + stage}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await installFakeCall(page);
    await routeFakeCall(page, sampleReply);
    let posts = 0, checkSeen = false, summaries = 0;
    let release!: () => void;
    const hold = new Promise<void>(resolve => { release = resolve; });
    await page.route("**/api/check", async route => {
      if (String(route.request().postDataJSON()?.text).includes(LAST)) {
        checkSeen = true;
        await hold;
      }
      await route.fallback();
    });
    await page.route("**/api/helper-email", route => {
      posts++;
      return route.fulfill({ json: { ok: true, id: "test" } });
    });
    await page.route("**/api/summary", route => {
      summaries++;
      return route.fulfill({ json: { ok: true, title: "Test call", about: [], verdict: "ok", reasons: [], todo: [] } });
    });
    await page.addInitScript(() => {
      (window as any).__audio587 = 0;
      AnalyserNode.prototype.getFloatTimeDomainData = function (samples) {
        samples.fill((window as any).__audio587);
      };
    });
    await page.goto(APP + "allow-microphone");
    await waitForHydration(page);
    await page.evaluate(helper => (window as any).__myCallHelperDb.setHelper(helper), SARAH);
    await page.evaluate(() => { (window as any).__document587 = true; });
    await page.getByTestId("allow-continue").click();
    await page.waitForURL(/\/listening/);
    await waitConnected(page);
    await page.waitForTimeout(650);
    await page.getByTestId("said-it").click();
    const id = await page.evaluate(() => sessionStorage.getItem("mch.activeCall"));
    expect(id).toBeTruthy();
    const commits = () => page.evaluate(() => (window as any).__fake.pcs.at(-1).dc.sent.filter((m: string) => m.includes("input_audio_buffer.commit")).length);
    const audio = (level: number) => page.evaluate(level => { (window as any).__audio587 = level; }, level);
    const speak = async (line: string) => {
      const before = await commits();
      await audio(0.2);
      await page.waitForTimeout(350);
      await audio(0);
      await expect.poll(commits).toBe(before + 1);
      await hear(page, line);
    };
    await speak(SAMPLE_LINES[0]);
    await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet");
    const read = () => page.evaluate(id => (window as any).__myCallHelperDb.getCall(id), id);
    if (stage === "words") {
      const before = await commits();
      await audio(0.2);
      await page.waitForTimeout(350);
      await page.getByTestId("stop-listening").click();
      await expect.poll(commits).toBe(before + 1);
      await page.evaluate(() => (window as any).__fake.pcs.at(-1).emit({ type: "input_audio_buffer.committed", item_id: "final587" }));
    } else {
      await speak(LAST);
      await expect.poll(() => checkSeen).toBe(true);
      await page.getByTestId("stop-listening").click();
    }
    await expect.poll(() => page.evaluate(() => (window as any).__fake.tracks.every((track: MediaStreamTrack) => track.readyState === "ended"))).toBe(true);
    if (stage === "save") {
      await page.evaluate(() => {
        const descriptor = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, "oncomplete")!;
        const held: (() => void)[] = [];
        (window as any).__held587 = held;
        Object.defineProperty(IDBTransaction.prototype, "oncomplete", {
          configurable: true,
          get() { return descriptor.get!.call(this); },
          set(fn) {
            if (this.mode !== "readwrite" || !fn) return descriptor.set!.call(this, fn);
            descriptor.set!.call(this, (event: Event) => held.push(() => fn.call(this, event)));
          },
        });
        (window as any).__release587 = () => {
          Object.defineProperty(IDBTransaction.prototype, "oncomplete", descriptor);
          held.splice(0).forEach(done => done());
        };
      });
      release();
      await expect.poll(() => page.evaluate(() => (window as any).__held587.length)).toBeGreaterThan(0);
    }
    if (stage === "reload") {
      await expect.poll(async () => (await read()).endingPending).toBeTruthy();
      await page.reload();
      await page.goto(APP + `call?id=${id}&writing=1`);
      await expect(page.getByRole("heading", { name: "I couldn't check all of this call", exact: true })).toBeVisible();
      expect(summaries).toBe(0);
      expect(posts).toBe(0);
      expect((await read()).checkedUpTo).toBeLessThan((await read()).fullText.length);
      release();
      return;
    }
    await page.goBack();
    await expect(page).toHaveURL(/\/allow-microphone/);
    expect(await page.evaluate(() => (window as any).__document587)).toBe(true);
    if (stage === "deleted") {
      await page.evaluate(id => (window as any).__myCallHelperDb.deleteCall(id), id);
    } else if (stage === "changed helper") {
      await page.evaluate(() => (window as any).__myCallHelperDb.setHelper({ name: "Jo", email: "jo@example.com", phone: "" }));
    } else if (stage === "new call") {
      await page.getByTestId("allow-continue").click();
      await page.waitForURL(/\/listening/);
      await waitConnected(page, 2);
      expect(await page.evaluate(() => sessionStorage.getItem("mch.activeCall"))).not.toBe(id);
    }
    if (stage === "words") {
      await page.evaluate(last => (window as any).__fake.pcs.at(-1).emit({ type: "conversation.item.input_audio_transcription.completed", item_id: "final587", transcript: last }), LAST);
    }
    release();
    if (stage === "save") await page.evaluate(() => (window as any).__release587());
    if (stage === "deleted") {
      await expect.poll(() => page.evaluate(() => (window as any).__fake.pcs[0].closed)).toBe(true);
      expect(await read()).toBeUndefined();
      expect(posts).toBe(0);
      return;
    }
    await expect.poll(async () => (await read())?.verdict, { timeout: 12000 }).toBe("stop");
    const record = await read();
    expect(record.fullText).toContain(LAST);
    expect(JSON.stringify(record.reasons)).toContain("That code unlocks your account");
    await expect.poll(async () => (await read()).length).toBeGreaterThan(0);
    if (stage === "changed helper") {
      expect(posts).toBe(0);
    } else {
      await expect.poll(() => posts).toBe(1);
    }
    if (stage === "new call") {
      expect(await page.evaluate(() => sessionStorage.getItem("mch.activeCall"))).not.toBe(id);
      expect(await page.evaluate(() => (window as any).__fake.tracks.at(-1).readyState)).toBe("live");
      await expect(page.getByTestId("listening")).toBeVisible();
    } else {
      expect(await page.evaluate(() => (window as any).__fake.tracks.every((track: MediaStreamTrack) => track.readyState === "ended"))).toBe(true);
    }
  });
}
