/**
 * An audio engine with no speaker behind it, for code that only listens. The usual engine is
 * driven by the speaker, and opening that can take seconds the first time: it says "running"
 * but drops the microphone's sound until then (issue 415). Chrome, Edge and Samsung Internet
 * have this option; Safari and Firefox ignore it and give the usual engine.
 */
export function speakerlessContext(): AudioContext {
  try {
    return new AudioContext({ sinkId: { type: "none" } } as AudioContextOptions);
  } catch {
    return new AudioContext();
  }
}
