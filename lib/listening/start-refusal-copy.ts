import type { StartRefusal } from "@/lib/transcription/server-client";

export const earlyEndCopy = "My listening stopped earlier than it should have. Your notes and the words so far are kept. Please press Start again to keep going.";

export function startRefusalCopy(reason: StartRefusal, restart: boolean, practice = false) {
  if (practice) return {
    title: restart ? "I can't continue the practice call right now" : "I can't start the practice call right now",
    text: reason === "busy" ? "A lot of people are using My Call Helper at the moment. Please try again later."
      : reason === "rate_limited" ? "The practice call was started many times in the last few minutes. Please wait up to 10 minutes, then press Try again."
      : "Something went wrong on our side. Please try again in a few minutes.",
  };
  if (reason === "fault") return {title: "I can't start listening right now", text: "Something went wrong on our side. Please try again in a few minutes. If you're on a call now and something feels wrong, please hang up and call back on a number you trust."};
  const prefix = reason === "busy"
    ? "A lot of people are using My Call Helper at the moment. Please try again later."
    : "Listening was started many times in the last few minutes. Please wait up to 10 minutes, then press Try again.";
  return {
    title: restart ? "I can't start listening again right now" : "I can't start listening right now",
    text: prefix + (restart
      ? " I can't give advice right now. If you're not sure about this call, please hang up and call back on a number you trust."
      : " If you're on a call now and something feels wrong, please hang up and call back on a number you trust."),
  };
}
