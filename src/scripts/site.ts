// Entry point loaded on every page by src/layouts/Site.astro.
import { setupCursor } from './cursor';
import { setupFilms } from './films';
import { setupMedia } from './media';
import { setupScrollMotion } from './motion';
import { setupDraggableLabels, setupPageNavigation } from './navigation';
import { setupSound } from './sound';
import { setupWashArrival } from './wash';

setupMedia();
setupScrollMotion();
setupCursor();
setupFilms();
setupSound();
setupDraggableLabels();
setupPageNavigation();
setupWashArrival();
