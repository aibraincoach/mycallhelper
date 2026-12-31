type Attempt = { generation: number; probe: boolean };

/** Count unanswered results, not simultaneous requests. Once paused, exactly
 * one probe may run after the cooldown. An older answer can clear the outage;
 * older failures cannot extend a pause. */
export class AstraCheckPause {
  private failures = 0;
  private generation = 0;
  private until = 0;
  private pauseMs = 0;
  private probePending = false;

  begin(now: number): Attempt | null {
    if (now < this.until || this.probePending) return null;
    const probe = this.pauseMs > 0;
    if (probe) this.probePending = true;
    return { generation: this.generation, probe };
  }

  finish(attempt: Attempt, now: number, answered: boolean): void {
    if (answered) {
      this.failures = 0;
      if (this.pauseMs > 0) this.generation++;
      this.until = 0;
      this.pauseMs = 0;
      this.probePending = false;
      return;
    }
    if (attempt.generation !== this.generation) return;
    if (!attempt.probe && ++this.failures < 3) return;
    this.pauseMs = attempt.probe ? Math.min(this.pauseMs * 2, 300_000) : 60_000;
    this.until = now + this.pauseMs;
    this.generation++;
    this.probePending = false;
  }

  /** Admission refusal is free; it is not a provider timeout. */
  abandon(attempt: Attempt): void {
    if (attempt.probe && attempt.generation === this.generation) this.probePending = false;
  }
}

export const astraCheckPause = new AstraCheckPause();
