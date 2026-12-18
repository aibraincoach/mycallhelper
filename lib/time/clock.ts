// Slice 54b (issue 172, audit #23): one clock format for screen times. English is fixed
// en-US, 12-hour with AM/PM, and ":00" is dropped on the hour ("3 PM", "3:45 PM").
// French and Spanish keep their own locale's format.
export function formatClockTime(value: Date | string, locale?: string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (!locale) {
    return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).replace(":00", "");
  }
  return date.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
}
