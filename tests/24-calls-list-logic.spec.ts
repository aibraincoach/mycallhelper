import { expect, test } from "@playwright/test";
import { groupCallsByDay } from "../lib/calls/group-by-day";
import { searchCalls } from "../lib/calls/search";
import { listLine, listTitle } from "../lib/calls/list-line";
import { verdictLabel } from "../lib/calls/label";
import type { CallRecord } from "../lib/db";

const base = (overrides: Partial<CallRecord>): CallRecord => ({
  id: "x",
  startTime: "2026-12-15T11:00:00.000Z",
  length: 120,
  title: "",
  about: [],
  notes: [],
  fullText: "",
  verdict: "ok",
  reasons: [],
  todoStates: {},
  falseAlarm: false,
  hungUp: false,
  ...overrides,
});

test.describe("calls list helpers", () => {
  test("groups Today and Yesterday", () => {
    const now = new Date("2026-12-16T15:00:00");
    const groups = groupCallsByDay(
      [
        base({ id: "t", startTime: "2026-12-16T10:00:00.000Z", title: "Today call" }),
        base({ id: "y", startTime: "2026-12-15T10:00:00.000Z", title: "Yesterday call" }),
      ],
      now,
    );
    expect(groups.map((g) => g.heading)).toEqual(["Today", "Yesterday"]);
  });

  test("search matches notes and title", () => {
    const calls = [
      base({ id: "1", title: "Doctor visit", notes: [], fullText: "" }),
      base({ id: "2", title: "Bank", notes: ["refill prescription"], fullText: "" }),
    ];
    expect(searchCalls(calls, "doctor").map((c) => c.id)).toEqual(["1"]);
    expect(searchCalls(calls, "prescription").map((c) => c.id)).toEqual(["2"]);
  });

  test("legacy list title and line fallbacks", () => {
    expect(listTitle(base({ title: "" }))).toBe("Call");
    expect(listLine(base({ fullText: "Hello from the pharmacy about your refill." }))).toContain("pharmacy");
    expect(listLine({ ...base({}), about: ["First bullet"] })).toBe("First bullet");
  });

  test("verdict labels are packet copy", () => {
    expect(verdictLabel("ok").text).toBe("No warning signs");
    expect(verdictLabel("careful").text).toBe("Be careful");
    expect(verdictLabel("stop").text).toBe("Scam warning");
  });
});