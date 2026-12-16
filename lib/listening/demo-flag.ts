// Slice 11: the production sample-call entry is `/listening?demoSample=1`.
//
// #80 (A3): the query is kept for the whole sample, so a reload mid-sample is
// still a sample entry and never opens the microphone.

const QUERY_KEY = "demoSample";

/** True when this navigation should play the public sample. */
export function isDemoSampleEntry(): boolean {
  if (typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get(QUERY_KEY) === "1";
}
