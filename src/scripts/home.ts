const overlay = document.querySelector<HTMLElement>('.hover-title');
const hover = matchMedia('(hover: hover) and (pointer: fine) and (min-width: 701px)');
if (overlay) {
  document.querySelectorAll<HTMLElement>('[data-overlay]').forEach((card) => {
    const show = () => {
      if (!hover.matches) return;
      overlay.textContent = card.dataset.overlay || '';
      overlay.classList.add('visible');
    };
    const hide = () => overlay.classList.remove('visible');
    card.addEventListener('pointerenter', show);
    card.addEventListener('pointerleave', hide);
    card.addEventListener('focus', show);
    card.addEventListener('blur', hide);
    card.addEventListener('click', hide);
  });
  window.addEventListener('pageshow', () => overlay.classList.remove('visible'));
}

function openIndex() {
  if (window.location.hash === '#project-index')
    document.querySelector<HTMLDetailsElement>('#project-index details')?.setAttribute('open', '');
}
openIndex();
window.addEventListener('hashchange', openIndex);
