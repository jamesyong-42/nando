/** How long a link of the menu has to bring its page, or the wash over this one, in ms. */
const FOLLOWED = 600;

/** The menu of a phone (src/components/SiteNav.astro): layout.css shows it by its button. */
export function setupMenu() {
  const button = document.querySelector('.menu-button');
  if (!button) return;
  const set = (open: boolean) => (button.ariaExpanded = String(open));
  const close = () => set(false);
  button.addEventListener('click', () => set(button.ariaExpanded !== 'true'));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close();
  });
  // A link to a place on this page leaves the page open, as does Back to one.
  button.nextElementSibling?.addEventListener('click', (event) => {
    if ((event.target as Element).closest('a')) setTimeout(close, FOLLOWED);
  });
  window.addEventListener('pageshow', close);
}
