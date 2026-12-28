import { after } from "next/server";
import { alarmsSettled } from "./alarm";

/**
 * Keep an alarm send alive after the answer. A real Route Handler has a request
 * scope, so after() runs. Tests that call POST directly have none; after()
 * throws there, and the route still answers.
 */
export function scheduleAlarmMail(): void {
  try {
    after(() => alarmsSettled());
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (!message.includes("called outside a request scope")) throw error;
  }
}
