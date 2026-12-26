// Drop orders at runtime (slice 07 wave C; PM decisions 1 and 5).
//
// The mockups apply drop steps once per static panel. The app applies them
// live: on every resize, text-size step, contrast change and state change it
// starts from no drops and applies the steps in order, only until the pinned
// block fits. The never-dropped lines are never touched, and nothing is
// shrunk beyond the listed steps: if the block still overflows after the last
// step, the result says so (dev log), and the layout is left as is.

export type DropStep = {
  /** Class added to the listening screen root for this step. */
  cls: string;
  label: string;
  /** Applied on phones only. */
  phoneOnly?: boolean;
};

/**
 * Where the screen is: a phone (under 500px), a stacked tablet (iPad portrait),
 * or a wide two-column layout (iPad landscape, laptop).
 */
export type Surface = "phone" | "stacked" | "wide";

/**
 * Slice 26 (Issue 113, boards LapSay / LapCalm at 480; designer 23:25Z): calm on a
 * wide layout. Nothing in the advice may scroll, so in order: the reminder's
 * short form, then the "Hang up if..." card as one sentence; after "I said it",
 * the card as one sentence, then "I'm listening. Talk as you normally would."
 * (the title stays).
 */
export const WIDE_CALM_REMINDER_DROPS: readonly DropStep[] = [
  { cls: "short-reminder", label: "short reminder line" },
  { cls: "short-reference", label: "“Hang up if...” card as one sentence" },
];
export const WIDE_CALM_DROPS: readonly DropStep[] = [
  { cls: "short-reference", label: "“Hang up if...” card as one sentence" },
  { cls: "drop-calm-line", label: "“I'm listening. Talk as you normally would.”" },
];

/**
 * Calm on phones while the #16 reminder shows (PM confirmed 02:53Z): the green
 * hearing line gives way, as it already does in STOP and
 * "Be careful" on phones. Never applied when the reminder is gone.
 */
export const PHONE_CALM_REMINDER_DROPS: readonly DropStep[] = [
  { cls: "drop-hearing", label: "hearing line", phoneOnly: true },
  { cls: "drop-calm-line", label: "“I'm listening. Talk as you normally would.”", phoneOnly: true },
  { cls: "drop-reference", label: "“Hang up if...” card", phoneOnly: true },
  // Slice 26 review: last, the reminder's short form, so the newest note keeps two lines.
  { cls: "short-reminder", label: "short reminder line", phoneOnly: true },
];

/**
 * Slice 26 (designer 01:24Z): on a phone the card is already one sentence and
 * takes the room it needs; Notes shrink. It never scrolls inside itself, and it
 * goes only when the newest note would otherwise be cut off. Designer 01:55Z: the
 * calm second line goes first, as on wide screens after "I said it".
 */
export const PHONE_CALM_DROPS: readonly DropStep[] = [
  { cls: "drop-calm-line", label: "“I'm listening. Talk as you normally would.”", phoneOnly: true },
  { cls: "drop-reference", label: "“Hang up if...” card", phoneOnly: true },
  // Slice 62 (issue 160, S2): last, the hearing line, under 360px at 175%+ only, never while
  // a problem or the quiet card shows and never before the first note (scoped in CSS, so
  // elsewhere this step changes nothing).
  { cls: "drop-hearing-calm", label: "hearing line (calm, phones under 360px at 175%+)", phoneOnly: true },
];

/**
 * Slice 31 (#91, boards design/fixes/*Problem*): a problem in the status slot during calm.
 * First the "Hang up if..." list goes (on a tablet or laptop it is one sentence first, board
 * PadPProblemXL), then on a phone the Notes give way so the card has the screen (board
 * PhoneProblemXL). Issue 432: no word of the card ever goes, least of all "hang up and call
 * back". What still doesn't fit scrolls, with "More below".
 */
export const PROBLEM_DROPS: readonly DropStep[] = [
  { cls: "drop-reference", label: "“Hang up if...” card" },
  { cls: "drop-notes", label: "Notes", phoneOnly: true },
];
export const WIDE_PROBLEM_DROPS: readonly DropStep[] = [
  { cls: "short-reference", label: "“Hang up if...” card as one sentence" },
  ...PROBLEM_DROPS.filter((s) => !s.phoneOnly),
];

/**
 * Slice 57 (issue 178): calm while the app can't hear the call. The quiet card takes the
 * status card's place and never goes; it fits as the problem card does: the "Hang up if..."
 * card first (one sentence first on a tablet or laptop), then on a phone the Notes.
 */
export const QUIET_DROPS: readonly DropStep[] = [
  { cls: "drop-reference", label: "“Hang up if...” card" },
  { cls: "drop-notes", label: "Notes", phoneOnly: true },
  // PM ruling 05:55Z: the second sentence goes and the action stays; then, last resort, the
  // text whole. Never the heading.
  { cls: "short-quiet", label: "quiet text: first sentence (the action) only" },
  { cls: "drop-quiet-text", label: "quiet text, whole (last resort)" },
];
export const WIDE_QUIET_DROPS: readonly DropStep[] = [
  { cls: "short-reference", label: "“Hang up if...” card as one sentence" },
  ...QUIET_DROPS.filter((s) => !s.phoneOnly),
];

export const ALL_DROP_CLASSES: readonly string[] = [
  ...new Set(
    [...WIDE_CALM_REMINDER_DROPS, ...WIDE_CALM_DROPS, ...PHONE_CALM_DROPS, ...PHONE_CALM_REMINDER_DROPS, ...PROBLEM_DROPS, ...WIDE_PROBLEM_DROPS, ...QUIET_DROPS, ...WIDE_QUIET_DROPS].map(
      (s) => s.cls,
    ),
  ),
];

export type Level = "ok" | "careful" | "stop";

/** The steps that apply for this state and surface. */
export function stepsFor(level: Level, surface: Surface, reminderShowing = false, problemShowing = false, quietShowing = false): DropStep[] {
  // Issue 413: a warning never gives up a word. What doesn't fit scrolls, with "More below".
  if (level !== "ok") return [];
  const isPhone = surface === "phone";
  if (level === "ok" && problemShowing) return isPhone ? [...PROBLEM_DROPS] : [...WIDE_PROBLEM_DROPS];
  if (level === "ok" && quietShowing) return isPhone ? [...QUIET_DROPS] : [...WIDE_QUIET_DROPS];
  if (level === "ok" && isPhone) return [...(reminderShowing ? PHONE_CALM_REMINDER_DROPS : PHONE_CALM_DROPS)];
  if (level === "ok" && surface === "wide") return [...(reminderShowing ? WIDE_CALM_REMINDER_DROPS : WIDE_CALM_DROPS)];
  return [];
}

export type FitResult = {
  /** Classes applied, in order. */
  applied: string[];
  /** Whether the block fits with them. */
  fits: boolean;
};

/**
 * Apply steps in order, only until `fits(applied)` is true. `fits` measures
 * the real block with the given classes applied (the hook does the DOM work;
 * tests pass a model with fixed box sizes).
 */
export function chooseDrops(steps: readonly DropStep[], fits: (applied: string[]) => boolean): FitResult {
  const applied: string[] = [];
  if (fits(applied)) return { applied, fits: true };
  for (const step of steps) {
    applied.push(step.cls);
    if (fits(applied)) return { applied, fits: true };
  }
  return { applied, fits: false };
}
