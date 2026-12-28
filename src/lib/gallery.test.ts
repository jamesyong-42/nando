import { describe, expect, it } from 'vitest';
import { motionProgress } from '../scripts/lib/scroll-motion';
import { CARD, COLUMNS, PHONE_APART, phoneListTop, PITCH, travelAt } from './gallery';
import type { Rectangle } from './schema';

const at = (left: number, top = 0): Rectangle => [left, top, CARD.width, CARD.height];

describe('the travel of a card', () => {
  it('is that of its column, wherever in it the card stands', () => {
    const travels = COLUMNS.map((left) => travelAt(at(left)));
    expect(new Set(travels.map((travel) => travel?.y)).size).toBe(3);
    for (const [index, left] of COLUMNS.entries()) {
      expect(travelAt(at(left + 40, 900))).toBe(travels[index]);
    }
    expect(travelAt([690, 0, 316, 540])).toBe(travels[2]);
    // Off the page there is still a nearest column.
    expect(travelAt(at(1024))).toBe(travels[2]);
  });

  it('never brings two cards of a column nearer to each other than they were placed', () => {
    const scale = 1.67;
    for (const left of COLUMNS) {
      const motion = travelAt(at(left)) ?? {};
      const drawn = (top: number, scrollY: number) =>
        top +
        (motion.y ?? 0) *
          motionProgress(motion, { elementTop: top * scale, scrollY, viewportHeight: 878, scale });
      for (let scrollY = 0; scrollY < 6000; scrollY += 50) {
        const apart = drawn(1000 + PITCH, scrollY) - drawn(1000, scrollY);
        expect(apart).toBeGreaterThanOrEqual(PITCH - 1e-6);
      }
    }
  });

  it('is never fast', () => {
    for (const left of COLUMNS) {
      const { y = 0, speed = 0 } = travelAt(at(left)) ?? {};
      // The quickest a smoothstep goes is one and a half times its average.
      expect(1.5 * speed * Math.min(1, Math.abs(y) / 100)).toBeLessThanOrEqual(0.3 + 1e-9);
    }
  });
});

describe('the list on phones', () => {
  it('begins under the lowest thing a phone shows', () => {
    const statementPhoneFrame: Rectangle = [20, 700, 280, 180];
    const featured = [
      { phoneFrame: [20, 60, 280, 480] as Rectangle },
      { phoneFrame: [20, 5000, 280, 480] as Rectangle, desktopOnly: true },
    ];
    expect(phoneListTop({ featured, statementPhoneFrame })).toBe(880 + PHONE_APART);
  });
});
