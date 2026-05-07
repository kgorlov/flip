import { jitter } from './requestJitter';

export class ReconnectBackoff {
  private attempts = 0;

  constructor(
    private readonly minMs = 500,
    private readonly maxMs = 30_000
  ) {}

  nextDelay(): number {
    const delay = Math.min(this.maxMs, this.minMs * 2 ** this.attempts);
    this.attempts += 1;
    return jitter(delay, 0.28);
  }

  reset(): void {
    this.attempts = 0;
  }
}
