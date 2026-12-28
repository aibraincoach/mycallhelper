import { after } from "next/server";
import { alarmsSettled } from "./alarm";

/**
 * Keep an alarm send alive after the answer. The send is already started.
 * after() throws outside a request scope, and any other throw from it must
 * not turn the route's answer into an error.
 */
export function finishAlarmsAfterAnswer(): void {
  try {
    after(() => alarmsSettled());
  } catch {
    // Do nothing more. The send is already started.
  }
}
