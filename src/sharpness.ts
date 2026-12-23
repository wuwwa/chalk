const window = 90, slowFrame = 1 / 50, cleanFrame = 1 / 55, interruption = 0.5, stepDown = 0.8, worthwhile = 0.9, firstRetryAfter = 14, mostTries = 2;

export class Sharpness {
  ceiling: number;
  private spent = 0;
  private frames = 0;
  private trial: { ceiling: number; pace: number; tries: number } | null = null;
  private isCapped = false;
  private cleanWindows = 0;
  private retryAfter = firstRetryAfter;

  constructor(private readonly sharpest: number, private readonly plainest: number) { this.ceiling = sharpest; }

  pause() { this.spent = this.frames = 0; }

  changes(elapsed: number, ratio: number): boolean {
    if (elapsed > interruption) { this.pause(); return false; }
    this.spent += elapsed;
    if (++this.frames < window) return false;
    const pace = this.spent / this.frames, before = this.ceiling;
    this.pause();
    this.judge(pace, ratio);
    return this.ceiling !== before;
  }

  private judge(pace: number, ratio: number) {
    const { trial } = this;
    this.trial = null;
    if (trial && pace > trial.pace * worthwhile) {
      if (trial.tries < mostTries && this.ceiling > this.plainest) { this.trial = { ...trial, tries: trial.tries + 1 }; this.stepDown(ratio); return; }
      this.ceiling = trial.ceiling; this.isCapped = true; return;
    }
    if (pace > slowFrame && !this.isCapped && this.ceiling > this.plainest) {
      this.trial = { ceiling: this.ceiling, pace, tries: 1 };
      this.stepDown(ratio);
    }
    this.cleanWindows = pace < cleanFrame ? this.cleanWindows + 1 : 0;
    if (this.ceiling >= this.sharpest || this.cleanWindows < this.retryAfter) return;
    this.retryAfter *= 2; this.cleanWindows = 0; this.isCapped = false; this.ceiling = Math.min(this.sharpest, this.ceiling / stepDown);
  }

  private stepDown(ratio: number) { this.ceiling = Math.max(this.plainest, Math.min(this.ceiling, ratio) * stepDown); }
}
