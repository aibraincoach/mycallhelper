/** Mode-on backup checks stop sending provider requests during a sustained outage.
 * The first three simultaneous attempts may run; once paused, exactly one probe
 * can run after each cooldown. A good answer restores ordinary operation. */
export class AstraCheckPause {
  private failures = 0;
  private pending = 0;
  private until = 0;
  private pauseMs = 0;

  begin(now: number): boolean {
    if (now < this.until) return false;
    if (this.pauseMs > 0 ? this.pending > 0 : this.pending + this.failures >= 3) return false;
    this.pending++;
    return true;
  }

  finish(now: number, answered: boolean): void {
    this.pending = Math.max(0, this.pending - 1);
    if (answered) {
      this.failures = 0;
      this.until = 0;
      this.pauseMs = 0;
      return;
    }
    this.failures++;
    if (this.failures < 3) return;
    this.pauseMs = this.pauseMs ? Math.min(this.pauseMs * 2, 300_000) : 60_000;
    this.until = now + this.pauseMs;
  }

  /** Admission refusal is free; it is not a provider timeout. */
  abandon(): void { this.pending = Math.max(0, this.pending - 1); }
}

export const astraCheckPause = new AstraCheckPause();
