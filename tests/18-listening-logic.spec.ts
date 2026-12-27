import { expect, test } from "@playwright/test";
import { nextBackstopMs } from "../lib/listening/demo-audio";
import { HEARING_COPY, QUIET_AFTER_MS, createHearingMonitor } from "../lib/listening/hearing";
import { formatElapsed, spokenElapsed } from "../lib/listening/top-bar-store";
import { PROBLEMS } from "../lib/listening/problems";

// Pure tests for slice 07 wave A (no browser, no API calls).

test.describe("hearing line (packet §4.4)", () => {
  test("copy is the packet's, verbatim", () => {
    expect(HEARING_COPY.hearing).toBe("I can hear the call.");
    expect(HEARING_COPY.quiet).toBe("I can't hear the call yet. Could you turn up your phone's speaker or move the phone closer?");
  });

  test(`turns quiet after exactly ${QUIET_AFTER_MS} ms without sound, and back on sound`, () => {
    const m = createHearingMonitor(0);
    expect(m.step(0, 9_999)).toBe("hearing");
    expect(m.step(0, 10_000)).toBe("quiet");
    expect(m.step(0.2, 10_020)).toBe("hearing");
    expect(m.step(0, 20_019)).toBe("hearing");
    expect(m.step(0, 20_020)).toBe("quiet");
  });

  test("counts from the start of listening, not from the first sound", () => {
    const m = createHearingMonitor(5_000);
    expect(m.step(0, 14_999)).toBe("hearing");
    expect(m.step(0, 15_000)).toBe("quiet");
  });

  test("pinHearing stays hearing through long silence (sample / demo playback)", () => {
    const m = createHearingMonitor(0, { pinHearing: true });
    expect(m.step(0, 99_999)).toBe("hearing");
    expect(m.step(0.5, 100_000)).toBe("hearing");
  });
});

test.describe("sample end backstop", () => {
  test("a finished recording closes now; a paused one waits twice", () => {
    expect(nextBackstopMs(0, 0)).toBeNull();
    expect(nextBackstopMs(12, 0)).toBe(27_000);
    expect(nextBackstopMs(12, 2)).toBeNull();
  });
});

test.describe("listening pill", () => {
  test("formats the timer as m:ss, minutes carrying on past an hour", () => {
    expect(formatElapsed(0)).toBe("0:00");
    expect(formatElapsed(252_000)).toBe("4:12");
    expect(formatElapsed(3_903_000)).toBe("65:03");
    expect(formatElapsed(-5)).toBe("0:00");
  });

  test("the phone pill's accessible name is spoken words (design decision 3)", () => {
    expect(spokenElapsed(252_000)).toBe("Listening, 4 minutes 12 seconds");
    expect(spokenElapsed(61_000)).toBe("Listening, 1 minute 1 second");
    expect(spokenElapsed(9_000)).toBe("Listening, 9 seconds");
  });
});

test("problem screens: packet §4.8 copy, verbatim", () => {
  expect(PROBLEMS.a.title).toBe("I'm sorry — I can't use the microphone.");
  expect(PROBLEMS.b.title).toBe("I'm sorry — I can't find a microphone.");
  expect(PROBLEMS.c.title).toBe("I've lost the internet connection");
  expect(PROBLEMS.d.title).toBe("Something went wrong on our side");
  expect(PROBLEMS.d.text).toBe(PROBLEMS.c.text); // "Same text as c."
  expect(PROBLEMS.e).toEqual({ title: "This browser can't listen", text: "Could you open this page in Chrome, Edge, or Safari?", tryAgain: false });
});
