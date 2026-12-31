import { randomUUID } from "node:crypto";

export function fakeStartAnswer(sdp = "v=0 fake-answer") {
  return { sdp, pass: `fake-call-pass-${randomUUID()}` };
}
