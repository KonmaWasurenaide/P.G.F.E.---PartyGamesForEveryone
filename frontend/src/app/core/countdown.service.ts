import { computed, Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class CountdownService {
  readonly remainingMs = signal(0);
  readonly totalDurationMs = signal(0);
  readonly progress = computed(() => {
    const total = this.totalDurationMs();
    return total > 0 ? Math.min(1, this.remainingMs() / total) : 0;
  });

  private deadlineAt = 0;
  private timer?: ReturnType<typeof setInterval>;

  start(remainingMs: number, totalDurationMs: number): void {
    if (
      !Number.isFinite(remainingMs) ||
      !Number.isFinite(totalDurationMs) ||
      remainingMs < 0 ||
      totalDurationMs <= 0
    ) {
      throw new RangeError('Érvénytelen visszaszámlálási időtartam.');
    }

    this.stop();
    this.totalDurationMs.set(totalDurationMs);
    this.deadlineAt = performance.now() + remainingMs;
    this.updateRemaining();
    this.timer = setInterval(() => this.updateRemaining(), 50);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
    this.deadlineAt = 0;
    this.remainingMs.set(0);
    this.totalDurationMs.set(0);
  }

  private updateRemaining(): void {
    const remaining = Math.max(0, this.deadlineAt - performance.now());
    this.remainingMs.set(remaining);
    if (remaining === 0 && this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }
}
