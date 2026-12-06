/** The longest step integrated at once; longer frames are split up. */
const STEP = 1 / 120;
/** Below these, with the page still, the speed counts as zero. */
const REST_SPEED = 12;
const REST_RATE = 150;

/**
 * How fast the page scrolls, followed by a slightly underdamped spring: the value
 * eases towards the measured speed, and when scrolling stops it swings a little past
 * zero before it settles. That swing is what makes the pictures feel elastic.
 */
export class ScrollSpeed {
  /** The followed speed, in px per second. Positive while scrolling down. */
  value = 0;
  private rate = 0;

  /**
   * @param full The speed (px/s) at which `amount` reaches 1.
   * @param frequency How quickly the spring follows, in radians per second.
   * @param damping 1 is critical damping; lower values overshoot more.
   */
  constructor(
    readonly full = 2500,
    private readonly frequency = 14,
    private readonly damping = 0.62,
  ) {}

  /** The followed speed as a share of full speed, from −1 to 1. */
  get amount(): number {
    return Math.max(-1, Math.min(1, this.value / this.full));
  }

  /** True once the page is still and the spring has come to rest. */
  get settled(): boolean {
    return this.value === 0 && this.rate === 0;
  }

  /** Advances by `seconds`, during which the page scrolled `distance` px. */
  step(distance: number, seconds: number): void {
    if (seconds <= 0) return;
    const measured = distance / seconds;
    const stiffness = this.frequency ** 2;
    const friction = 2 * this.damping * this.frequency;
    for (let remaining = seconds; remaining > 0; remaining -= STEP) {
      const dt = Math.min(remaining, STEP);
      this.rate += (stiffness * (measured - this.value) - friction * this.rate) * dt;
      this.value += this.rate * dt;
    }
    if (measured === 0 && Math.abs(this.value) < REST_SPEED && Math.abs(this.rate) < REST_RATE) {
      this.value = 0;
      this.rate = 0;
    }
  }
}
