import { setupCardTilt } from './card-tilt';
import { still } from './lib/preferences';

// Entry point for a case study (src/pages/[slug].astro).

if (!still()) setupCardTilt();
