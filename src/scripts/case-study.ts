import { setupCardTilt } from './card-tilt';
import { still } from './lib/preferences';
import { setupPhoneMotion } from './phone-motion';
import { setupRise } from './rise';

// Entry point for a case study (src/pages/[slug].astro).

if (!still()) {
  setupCardTilt();
  setupPhoneMotion();
  setupRise();
}
