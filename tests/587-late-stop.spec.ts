import { expect, test } from "./fixtures";
import { installFakeCall, routeFakeCall, hear, waitConnected, setConnection } from "./73-real-path";
import { SAMPLE_LINES, sampleReply, SARAH } from "./listening-script";
import { APP, waitForHydration } from "./helpers";

const LAST = SAMPLE_LINES[4];

for (const stage of ["words", "check", "save", "reload", "deleted", "changed helper", "new call", "missing live record", "helper read hangs", "final write fails", "reconnect held"] as const) {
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
    await page.waitForTimeout(650);
    const read = () => page.evaluate(id => (window as any).__myCallHelperDb.getCall(id), id);
    if (stage === "missing live record") {
      await page.evaluate(() => {
        const get = IDBObjectStore.prototype.get;
        IDBObjectStore.prototype.get = function (key) {
          return get.call(this, this.name === "calls" ? "absent-test-record" : key);
        };
      });
      await speak(LAST);
      await expect.poll(() => checkSeen).toBe(true);
      release();
      await expect(page.getByTestId("status-stop")).toBeVisible();
      await expect.poll(() => posts).toBe(1);
      return;
    }
    if (stage === "reconnect held") {
      let releaseConnect!: () => void;
      let connecting = false;
      const connectHold = new Promise<void>(resolve => { releaseConnect = resolve; });
      await page.route("**/api/transcription/secret", async route => {
        if (!connecting) { connecting = true; await connectHold; }
        await route.fallback();
      });
      await setConnection(page, "failed");
      await expect(page.getByTestId("listening-try-again")).toBeVisible();
      await page.waitForTimeout(650);
      await page.getByTestId("listening-try-again").click();
      await expect.poll(() => connecting).toBe(true);
      await page.getByTestId("stop-listening").click();
      await page.goBack();
      await expect(page).toHaveURL(/\/allow-microphone/);
      await page.getByTestId("allow-continue").click();
      await page.waitForURL(/\/listening/);
      await waitConnected(page, 2);
      const active = await page.evaluate(() => sessionStorage.getItem("mch.activeCall"));
      releaseConnect();
      await page.waitForTimeout(1200);
      expect(await page.evaluate(() => sessionStorage.getItem("mch.activeCall"))).toBe(active);
      expect(active).not.toBe(id);
      expect(await page.evaluate(() => (window as any).__fake.pcs.filter((pc: any) => !pc.closed).length)).toBe(1);
      await expect(page.getByTestId("listening-problem-status")).toHaveText("Listening");
      return;
    }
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
    if (stage === "final write fails") {
      await page.evaluate(() => {
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (value, key) {
          if (this.name === "calls" && value.endingPending === false && !value.summaryFailed) throw new DOMException("Forced final metadata write failure", "QuotaExceededError");
          return put.call(this, value, key);
        };
      });
    }
    if (stage === "save") {
      await page.evaluate(() => {
        const descriptor = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, "oncomplete")!;
        const held: (() => void)[] = [];
        let released = false;
        (window as any).__held587 = held;
        Object.defineProperty(IDBTransaction.prototype, "oncomplete", {
          configurable: true,
          get() { return descriptor.get!.call(this); },
          set(fn) {
            if (this.mode !== "readwrite" || !fn) return descriptor.set!.call(this, fn);
            descriptor.set!.call(this, (event: Event) => {
              if (released) fn.call(this, event);
              else held.push(() => fn.call(this, event));
            });
          },
        });
        (window as any).__release587 = () => {
          released = true;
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
    if (stage === "helper read hangs") {
      await page.evaluate(() => {
        const get = IDBObjectStore.prototype.get;
        const descriptor = Object.getOwnPropertyDescriptor(IDBRequest.prototype, "onsuccess")!;
        const held = new WeakSet<IDBRequest>();
        IDBObjectStore.prototype.get = function (key) {
          const request = get.call(this, key);
          if (this.name === "helper") held.add(request);
          return request;
        };
        Object.defineProperty(IDBRequest.prototype, "onsuccess", {
          configurable: true, get() { return descriptor.get!.call(this); },
          set(fn) { descriptor.set!.call(this, held.has(this) ? () => {} : fn); },
        });
      });
    }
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
    if (stage === "final write fails") {
      await page.getByTestId("top-bar-brand").click();
      await page.waitForURL(/\/my-calls/);
      await page.getByTestId("call-row").and(page.locator(`[href="/call?id=${id}"]`)).click();
      await expect(page.getByTestId("verdict-card")).toHaveAttribute("data-verdict", "stop");
      await expect(page.getByTestId("summary-save-retry")).toBeVisible();
      expect((await read()).endingPending).toBeTruthy();
      expect(summaries).toBe(0);
      await expect.poll(() => posts).toBe(1);
      return;
    }
    expect(record.fullText).toContain(LAST);
    expect(JSON.stringify(record.reasons)).toContain("That code unlocks your account");
    await expect.poll(async () => {
      const saved = await read();
      return { length: saved.length, pending: saved.endingPending };
    }).toEqual({ length: expect.any(Number), pending: false });
    expect((await read()).length).toBeGreaterThan(0);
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

test("587 stale interrupted marker settles without summary; partial speech never looks silent", async ({ page }) => {
  await page.goto(APP);
  await waitForHydration(page);
  await page.evaluate(async () => {
    const db = (window as any).__myCallHelperDb;
    const now = Date.now();
    await db.putCall({ id: "expired587", startTime: new Date(now - 60000).toISOString(), length: 0,
      endingPending: now - 31000, endingHeardWords: true, title: "", fullText: "",
      about: [], notes: [], verdict: "ok", reasons: [], todoStates: {}, falseAlarm: false, hungUp: false });
  });
  let summaries = 0;
  await page.route("**/api/summary", route => {
    summaries++;
    return route.fulfill({ json: { ok: true, title: "Incorrect summary", about: [], verdict: "ok", reasons: [], todo: [] } });
  });
  await page.goto(APP + "call?id=expired587&writing=1");
  await expect(page.getByRole("heading", { name: "I couldn't check this call", exact: true })).toBeVisible();
  const stored = await page.evaluate(() => (window as any).__myCallHelperDb.getCall("expired587"));
  expect(stored.endingPending).toBeFalsy();
  expect(stored.summaryFailed).toBe(true);
  expect(stored.length).toBe(29);
  expect(summaries).toBe(0);
});

test("587 sample with failed final write keeps STOP and can retry summary without email", async ({ page }) => {
  const { routeChecks, say } = await import("./listening-script");
  await routeChecks(page, sampleReply);
  let summaries = 0, posts = 0;
  await page.route("**/api/helper-email", route => {
    posts++;
    return route.fulfill({ json: { ok: true, id: "test" } });
  });
  await page.route("**/api/summary", route => {
    summaries++;
    return route.fulfill({ json: { ok: true, title: "Practice result", about: ["Practice words."], verdict: "ok", reasons: [], todo: [] } });
  });
  await page.goto(APP + "listening?demoSample=1&audioSource=script");
  await page.getByTestId("listening-pill").waitFor();
  await page.waitForFunction(() => !!(window as any).__myCallHelperScript);
  const id = await page.evaluate(() => sessionStorage.getItem("mch.activeCall"));
  await say(page, SAMPLE_LINES[0]);
  await say(page, LAST);
  await expect(page.getByTestId("status-stop")).toBeVisible();
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    (window as any).__restore587 = () => { IDBObjectStore.prototype.put = put; };
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === "calls" && value.endingPending === false && !value.summaryFailed) throw new DOMException("Forced final write failure", "QuotaExceededError");
      return put.call(this, value, key);
    };
  });
  await page.getByTestId("i-hung-up").click();
  await page.waitForTimeout(650);
  await page.getByTestId("after-open").click();
  await expect(page.getByTestId("practice-bar")).toBeVisible();
  await expect(page.getByTestId("verdict-card")).toHaveAttribute("data-verdict", "stop");
  await expect(page.getByTestId("summary-save-retry")).toBeVisible();
  expect(summaries).toBe(0);
  await page.evaluate(() => (window as any).__restore587());
  await page.getByTestId("summary-save-retry").click();
  await expect.poll(() => summaries).toBe(1);
  await expect.poll(() => page.evaluate(async id => (await (window as any).__myCallHelperDb.getCall(id)).summaryFailed, id)).toBe(false);
  expect(await page.evaluate(async id => (await (window as any).__myCallHelperDb.getCall(id)).endingPending, id)).toBeFalsy();
  expect(posts).toBe(0);
});

test("587 expired marker cannot make the call list unreadable when storage refuses writes", async ({ page }) => {
  await page.goto(APP);
  await waitForHydration(page);
  await page.evaluate(async () => {
    const db = (window as any).__myCallHelperDb;
    const now = Date.now();
    const base = { startTime: new Date(now - 60000).toISOString(), length: 10,
      title: "Saved call", fullText: "Earlier words.", about: [], notes: [], verdict: "stop",
      reasons: [{ quote: "", why: "Known warning" }], todoStates: {}, falseAlarm: false, hungUp: false };
    await db.putCall({ ...base, id: "old587", endingPending: now - 31000, endingHeardWords: true });
    await db.putCall({ ...base, id: "other587" });
  });
  await page.addInitScript(() => {
    const transaction = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (names, mode, options) {
      if (mode === "readwrite" && (typeof names === "string" ? names === "calls" : Array.from(names).includes("calls"))) {
        throw new DOMException("Storage refuses writes", "QuotaExceededError");
      }
      return transaction.call(this, names, mode, options);
    };
  });
  await page.goto(APP + "my-calls");
  await expect(page.getByTestId("call-row")).toHaveCount(2);
  await page.getByTestId("call-row").and(page.locator('[href="/call?id=old587"]')).click();
  await expect(page.getByTestId("verdict-card")).toHaveAttribute("data-verdict", "stop");
  await expect(page.getByText("Known warning", { exact: true })).toBeVisible();
});

test("587 late sender fallback distinguishes missing storage from a deleted call", async () => {
  const { sendHelperEmailForCallDetailed } = await import("../lib/helper-email/send-from-call");
  const { putCall, deleteCall } = await import("../lib/db");
  const previous = Object.getOwnPropertyDescriptor(globalThis, "indexedDB");
  const originalFetch = globalThis.fetch;
  const records = new Map<string, unknown>();
  const request = (result: unknown) => {
    const req: any = { result };
    queueMicrotask(() => req.onsuccess?.());
    return req;
  };
  const fake = {
    open: () => request({
      transaction: (name: string) => {
        const tx: any = {
          objectStore: () => ({
            get: (key: string) => request(name === "helper" ? SARAH : records.get(key)),
            put: (value: any) => { records.set(value.id, value); return request(value.id); },
            delete: (id: string) => { records.delete(id); return request(undefined); },
          }),
        };
        setTimeout(() => tx.oncomplete?.(), 0);
        return tx;
      },
    }),
  };
  Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: fake });
  let posts = 0;
  globalThis.fetch = (async (url) => {
    if (String(url) === "/api/session") return new Response(JSON.stringify({ token: "test", expiresAt: Date.now() + 600000 }));
    posts++;
    return new Response(JSON.stringify({ ok: true, id: "test" }));
  }) as typeof fetch;
  const call = { id: "unsaved-late587", startTime: new Date().toISOString(), length: 0,
    title: "", fullText: LAST, about: [], notes: [], verdict: "stop" as const,
    reasons: [{ quote: LAST, why: "Known warning" }], todoStates: {}, falseAlarm: false, hungUp: false };
  try {
    expect((await sendHelperEmailForCallDetailed(call, SARAH, "stop", call, true)).result).toBe("sent");
    expect(posts).toBe(1);
    const deleted = { ...call, id: "deleted-late587" };
    await putCall(deleted);
    await deleteCall(deleted.id);
    expect((await sendHelperEmailForCallDetailed(deleted, SARAH, "stop", deleted, true)).result).toBe("skipped");
    expect(posts).toBe(1);
    expect(records.has(deleted.id)).toBe(false);
  } finally {
    globalThis.fetch = originalFetch;
    if (previous) Object.defineProperty(globalThis, "indexedDB", previous);
    else Reflect.deleteProperty(globalThis, "indexedDB");
  }
});

test("587 another tab's old-marker view never writes over the original ending", async ({ page, context }) => {
  const { openScripted, routeChecks, say } = await import("./listening-script");
  await routeChecks(page, sampleReply);
  let release!: () => void;
  let seen = false;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/check", async route => {
    if (String(route.request().postDataJSON().text).includes(LAST)) {
      seen = true;
      await held;
    }
    await route.fallback();
  });
  await openScripted(page, { helper: SARAH });
  const id = await page.evaluate(() => sessionStorage.getItem("mch.activeCall"));
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet");
  await page.evaluate(() => {
    const descriptor = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, "oncomplete")!;
    const held: (() => void)[] = [];
    Object.defineProperty(IDBTransaction.prototype, "oncomplete", {
      configurable: true, get() { return descriptor.get!.call(this); },
      set(fn) {
        if (this.mode !== "readwrite" || !fn) return descriptor.set!.call(this, fn);
        descriptor.set!.call(this, (event: Event) => held.push(() => fn.call(this, event)));
      },
    });
    (window as any).__releaseLong587 = () => {
      Object.defineProperty(IDBTransaction.prototype, "oncomplete", descriptor);
      held.splice(0).forEach(done => done());
    };
  });
  await say(page, LAST);
  await expect.poll(() => seen).toBe(true);
  await page.getByTestId("stop-listening").click();
  await expect.poll(() => page.evaluate(async id => (await (window as any).__myCallHelperDb.getCall(id)).endingPending, id)).toBeTruthy();
  const second = await context.newPage();
  await second.addInitScript(() => {
    const now = Date.now;
    Date.now = () => now() + 31_000;
  });
  await second.goto(APP + "my-calls");
  const row = second.getByTestId("call-row").and(second.locator(`[href="/call?id=${id}"]`));
  await expect(row).toBeVisible();
  await expect(row.getByTestId("call-row-label")).toHaveText("Not checked");
  const raw = () => page.evaluate(id => new Promise<any>((resolve, reject) => {
    const open = indexedDB.open("mycallhelper");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const read = db.transaction("calls").objectStore("calls").get(id!);
      read.onsuccess = () => { resolve(read.result); db.close(); };
      read.onerror = () => reject(read.error);
    };
  }), id);
  expect((await raw()).endingPending).toBeTruthy();
  release();
  await page.evaluate(() => (window as any).__releaseLong587());
  await expect.poll(async () => (await raw()).endingPending).toBeFalsy();
  const final = await raw();
  expect(final.verdict).toBe("stop");
  expect(final.fullText).toContain(LAST);
  expect(final.checkedUpTo).toBe(final.fullText.length);
  expect(final.summaryFailed).not.toBe(true);
  await second.reload();
  await expect(row.getByTestId("call-row-label")).toHaveText("STOP");
  await second.close();
});
