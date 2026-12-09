// Entry point for the contact page (src/pages/contact.astro).
import { setupInstagramViewer, setupWechatCode } from './contact-cards';
import { still } from './lib/preferences';

if (!still()) {
  setupWechatCode();
  setupInstagramViewer();
}
