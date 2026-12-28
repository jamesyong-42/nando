// Entry point loaded on every page by src/layouts/Site.astro.
import { setupFilms } from './films';
import { setupJelly } from './jelly';
import { still } from './lib/preferences';
import { setupMedia } from './media';
import { setupMenu } from './menu';
import { setupScrollMotion } from './motion';
import { setupDraggableLabels, setupPageNavigation } from './navigation';
import { setupScrollCue } from './scroll-cue';
import { setupSound } from './sound';
import { setupWashArrival } from './wash';

if (!still()) {
  setupMedia();
  setupScrollMotion();
  setupFilms();
  setupMenu();
  setupSound();
  setupJelly();
  setupScrollCue();
  setupDraggableLabels();
  setupPageNavigation();
  setupWashArrival();
  // Nothing of it is needed before the page can be used.
  import('./cursor').then(({ setupCursor }) => setupCursor()).catch(() => undefined);
}
