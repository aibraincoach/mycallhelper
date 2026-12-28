const CAP = 20;
registerProcessor("early-audio", class extends AudioWorkletProcessor {
  constructor() { super(); this.q = []; this.open = false; this.quiet = 0; this.done = false; this.heard = false; this.port.onmessage = () => { this.open = true; }; }
  process(inputs, outputs) {
    const i = inputs[0][0], o = outputs[0][0];
    if (this.done) { if (i) o.set(i); return true; }
    if (i) { if (!this.heard) { this.heard = true; this.port.postMessage("started"); } this.q.push(i.slice()); }
    if (this.q.length > CAP * sampleRate / 128) this.q.shift();
    if (!this.open) return true;
    // Catch up by skipping quiet stretches longer than 200 ms, never speech.
    let b = this.q.shift();
    while (b && this.q.length) {
      let s = 0; for (const v of b) s += v * v;
      this.quiet = Math.sqrt(s / b.length) < 0.01 ? this.quiet + 128 / sampleRate : 0;
      if (this.quiet <= 0.2) break;
      b = this.q.shift();
    }
    if (b) o.set(b);
    if (!this.q.length) { this.done = true; this.port.postMessage("caught-up"); }
    return true;
  }
});
