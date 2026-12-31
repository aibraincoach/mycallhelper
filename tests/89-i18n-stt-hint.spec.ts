import { expect, test } from "./fixtures";
import { APP, MY_CALLS, waitForHydration } from "./helpers";
import { FAKE_DEVICE, FAKE_UI_ALLOW } from "./no-paid-calls";
import { POST as startRoute } from "../app/api/transcription/start/route";
import { resetPaidRouteBucketsForTests } from "../lib/server/deploy-gate/paid-route-guard";
import { mintSessionToken, SESSION_HEADER } from "../lib/server/deploy-gate/session-token";
import { transcriptionSessionBody, TRANSCRIPTION_MODEL } from "../lib/server/realtime-secret";
import { MCH_TEST_BASE, MCH_TEST_HOST_HEADER } from "./test-server";

// Slice 49 (issue 14), phase (b): the speech-to-text language hint, proved without a
// paid call (PLAN "Other cost points": the live fr/es sample is dropped).
// 1. The browser: a French or Spanish call sends {lang} to our start route alongside the SDP offer.
// 2. The server: our route turns it into audio.input.transcription.languages in the
//    client_secrets body (OpenAI is stubbed in-process; nothing leaves the machine).

test.use({ launchOptions: { args: [FAKE_DEVICE, FAKE_UI_ALLOW] } });
test.use({ allowedConsoleErrors: [/Failed to load resource: the server responded with a status of 502/] });

for (const lang of ["fr", "es", "en"] as const) {
  test(`browser: a ${lang} call's session request carries ${lang === "en" ? "no language" : `lang "${lang}"`}`, async ({ page }) => {
    await page.route("https://api.openai.com/**", (route) => route.abort());
    const bodies: Array<string | null> = [];
    await page.route("**/api/transcription/start", async (route) => {
      bodies.push(route.request().postData());
      await route.fulfill({ status: 502, body: "" });
    });
    // Slice 51 (issue 166): a cold /listening never opens the mic without a press. Give it
    // the start intent a press leaves, then open the listening screen in the preview language.
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(() => sessionStorage.setItem("mch.startIntent", String(Date.now())));
    await page.goto(`${APP}listening?lang=${lang}`);
    await expect(page.getByTestId("listen-connect-failed")).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.lang)).toBe(lang);
    expect(bodies.length).toBeGreaterThan(0);
    expect(JSON.parse(bodies[0] ?? "{}")).toEqual({lang,sdp:expect.any(String)});
    // The call stores its language for the helper email.
    const stored = await page.evaluate(async () => {
      const db = (window as unknown as { __myCallHelperDb: { getAllCalls(): Promise<Array<{ lang?: string }>> } }).__myCallHelperDb;
      const calls = await db.getAllCalls();
      return calls.map((c) => c.lang);
    });
    expect(stored).toContain(lang);
  });
}

test("body: fr and es add languages: [code]; en is byte-identical to before", () => {
  expect(JSON.stringify(transcriptionSessionBody("en"))).toBe(
    JSON.stringify({ session: { type: "transcription", audio: { input: { transcription: { model: TRANSCRIPTION_MODEL } } } } }),
  );
  for (const lang of ["fr", "es"] as const) {
    expect(transcriptionSessionBody(lang).session.audio.input.transcription).toEqual({ model: TRANSCRIPTION_MODEL, languages: [lang] });
  }
});

test("the key language is absent from the transcription body", () => {
  for (const lang of ["en", "fr", "es"] as const) {
    const transcription = transcriptionSessionBody(lang).session.audio.input.transcription as Record<string, unknown>;
    expect(Object.keys(transcription), lang).not.toContain("language");
  }
});

test("route: {lang} from the browser reaches OpenAI's client_secrets body (stubbed, no paid call)", async () => {
  const SECRET = "playwright-test-session-secret";
  process.env.SESSION_SECRET = SECRET;
  const sent: unknown[] = [];
  const realFetch = globalThis.fetch;
  const realKey = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "stub-not-a-key";
  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    if (String(_url).endsWith("/calls")) return new Response("v=0 answer", {status:201, headers:{Location:"/v1/realtime/calls/rtc_test"}});
    sent.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify({ value: "stub-secret", expires_at: 0 }), { status: 200 });
  }) as typeof fetch;
  try {
    for (const [body, expected] of [
      [JSON.stringify({ sdp:"v=0 test", lang: "fr" }), "fr"],
      [JSON.stringify({ sdp:"v=0 test", lang: "es" }), "es"],
      [JSON.stringify({sdp:"v=0 test"}), undefined],
      [JSON.stringify({ sdp:"v=0 test", lang: "de" }), undefined],
    ] as const) {
      resetPaidRouteBucketsForTests();
      const res = await startRoute(
        new Request(`${MCH_TEST_BASE}/api/transcription/start`, {
          method: "POST",
          headers: { host: MCH_TEST_HOST_HEADER, origin: MCH_TEST_BASE, "content-type": "application/json", [SESSION_HEADER]: mintSessionToken(Date.now(), SECRET).token },
          body,
        }),
      );
      expect(res.status, body).toBe(200);
      const last = sent[sent.length - 1] as {
        session: { audio: { input: { transcription: { languages?: string[] } } } };
      };
      expect(last.session.audio.input.transcription.languages, body).toEqual(expected ? [expected] : undefined);
    }
  } finally {
    globalThis.fetch = realFetch;
    if (realKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = realKey;
  }
});
