import { media } from './lib/preferences';

/**
 * The WeChat code. With a mouse it shows while the pointer is on the word, which CSS
 * does alone (contact.css). Pressing the word keeps it there, for touch screens and the
 * keyboard, until the word is pressed again, Escape, or a press anywhere else.
 */
export function setupWechatCode() {
  const holder = document.querySelector<HTMLElement>('[data-wechat]');
  const button = holder?.querySelector('button');
  const code = document.querySelector('.wechat-code');
  if (!holder || !button) return;
  // From here on the script answers a press; without it, focus alone shows the code.
  holder.dataset.ready = '';
  const kept = () => 'open' in holder.dataset;
  const keep = (open: boolean) => {
    if (open) holder.dataset.open = '';
    else delete holder.dataset.open;
    button.setAttribute('aria-expanded', String(open));
  };
  button.addEventListener('click', () => keep(!kept()));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && kept()) keep(false);
  });
  document.addEventListener('pointerdown', (event) => {
    if (!kept() || !(event.target instanceof Node)) return;
    // (A long press on the code itself reads it, in WeChat's own browser.)
    if (!holder.contains(event.target) && event.target !== code) keep(false);
  });
}

/** What the frame may do: run Instagram's page, and open its links in a new tab. */
const SANDBOX = 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox';

/**
 * Instagram in a small frame on the page. With a mouse and room for it, a plain click on
 * the link opens the profile in a dialog instead of leaving; everywhere else, and with a
 * modifier key, the link leads to Instagram as it always did. Nothing is asked of
 * Instagram before the dialog is opened.
 */
export function setupInstagramViewer() {
  const link = document.querySelector<HTMLAnchorElement>('a[data-instagram]');
  const viewer = document.querySelector<HTMLDialogElement>('dialog.instagram-viewer');
  const holder = viewer?.querySelector<HTMLElement>('.instagram-frame');
  if (!link || !viewer || !holder) return;
  // Wider than a phone (see PHONE in lib/preferences.ts), with a mouse or trackpad.
  const roomy = media('(hover: hover) and (pointer: fine) and (min-width: 701px)');

  link.setAttribute('aria-haspopup', 'dialog');
  link.addEventListener('click', (event) => {
    if (!roomy.matches || event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (!holder.querySelector('iframe')) {
      const frame = document.createElement('iframe');
      frame.src = holder.dataset.embed ?? link.href;
      frame.title = holder.dataset.title ?? 'Instagram';
      frame.setAttribute('sandbox', SANDBOX);
      frame.referrerPolicy = 'strict-origin-when-cross-origin';
      frame.addEventListener('load', () => (holder.dataset.loaded = ''), { once: true });
      holder.append(frame);
    }
    viewer.showModal();
  });
  // A press on the dialog itself, outside what it holds, is a press on its backdrop.
  viewer.addEventListener('click', (event) => {
    if (event.target === viewer) viewer.close();
  });
  // Too little room left for it: the link is the way again.
  roomy.addEventListener('change', () => {
    if (!roomy.matches && viewer.open) viewer.close();
  });
}
