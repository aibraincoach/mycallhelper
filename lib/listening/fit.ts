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

/** PM decision 1 (§0 rule 5): STOP fits by dropping in order. Email status is droppable (#6). */
export const STOP_DROPS: readonly DropStep[] = [
  { cls: "drop-hearing", label: "hearing line", phoneOnly: true },
  { cls: "drop-codes", label: "“Don't share any codes.”", phoneOnly: true },
  { cls: "drop-email", label: "email status" },
  { cls: "cap-stop-word", label: "STOP word capped at 150%", phoneOnly: true },
];

/** Phone STOP uses the full {@link STOP_DROPS} order (kept for wave-C tests and mockups). */
export const PHONE_STOP_DROPS: readonly DropStep[] = STOP_DROPS;

/** PM decision 5 (§4.5): "Be careful" on any surface; step 4 is phones only. */
export const CAREFUL_DROPS: readonly DropStep[] = [
  { cls: "drop-reason", label: "reason block" },
  { cls: "drop-careful-line", label: "“Something in this call is a warning sign.”" },
  { cls: "short-todo", label: "short what-to-do" },
  { cls: "drop-hearing", label: "hearing line", phoneOnly: true },
];

export const ALL_DROP_CLASSES: readonly string[] = [
  ...new Set([...STOP_DROPS, ...CAREFUL_DROPS].map((s) => s.cls)),
];

export type Level = "ok" | "careful" | "stop";

/**
 * Calm on phones while the #16 reminder shows (PM confirmed 02:53Z): the green
 * hearing line gives way, as it already does in STOP and
 * "Be careful" on phones. Never applied when the reminder is gone.
 */
export const PHONE_CALM_REMINDER_DROPS: readonly DropStep[] = [{ cls: "drop-hearing", label: "hearing line", phoneOnly: true }];

/** The steps that apply for this state and surface (STOP drops only on phones; calm only for the phone reminder). */
export function stepsFor(level: Level, isPhone: boolean, reminderShowing = false): DropStep[] {
  if (level === "careful") return CAREFUL_DROPS.filter((s) => isPhone || !s.phoneOnly);
  if (level === "stop") return STOP_DROPS.filter((s) => isPhone || !s.phoneOnly);
  if (level === "ok" && isPhone && reminderShowing) return [...PHONE_CALM_REMINDER_DROPS];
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
