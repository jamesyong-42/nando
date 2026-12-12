import { Spring } from '../../../scripts/lib/spring';

/** Below these, with the page still, the speed counts as zero. */
const REST_SPEED = 12;
const REST_RATE = 150;

/**
 * How fast the page scrolls, followed by a slightly underdamped spring: the value
 * eases towards the measured speed, and when scrolling stops it swings a little past
 * zero before it settles. That swing is what makes the pictures feel elastic.
 */
export class ScrollSpeed {
  private readonly spring: Spring;

  /**
   * @param full The speed (px/s) at which `amount` reaches 1.
   * @param frequency How quickly the spring follows, in radians per second.
   * @param damping 1 is critical damping; lower values overshoot more.
   */
  constructor(
    readonly full = 2500,
    frequency = 14,
    damping = 0.62,
  ) {
    this.spring = new Spring(frequency, damping);
  }

  /** The followed speed, in px per second. Positive while scrolling down. */
  get value(): number {
    return this.spring.value;
  }

  /** The followed speed as a share of full speed, from −1 to 1. */
  get amount(): number {
    return Math.max(-1, Math.min(1, this.spring.value / this.full));
  }

  /** True once the page is still and the spring has come to rest. */
  get settled(): boolean {
    return this.spring.value === 0 && this.spring.velocity === 0;
  }

  /**
   * Advances by `seconds`, during which the page scrolled `distance` px.
   * @param bounce How far it swings past zero, as a share of what it was made with.
   */
  step(distance: number, seconds: number, bounce = 1): void {
    if (seconds <= 0) return;
    const measured = distance / seconds;
    this.spring.step(measured, seconds, bounce);
    if (measured === 0) this.spring.settle(0, REST_SPEED, REST_RATE);
  }
}
