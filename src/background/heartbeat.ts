export class Heartbeat {
  private timer?: number;

  constructor(
    private readonly beat: () => void,
    private readonly intervalMs = 20_000
  ) {}

  start(): void {
    this.stop();
    this.timer = setInterval(this.beat, this.intervalMs) as unknown as number;
  }

  stop(): void {
    if (this.timer !== undefined) clearInterval(this.timer);
    this.timer = undefined;
  }
}
