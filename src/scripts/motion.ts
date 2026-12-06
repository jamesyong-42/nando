interface Motion {
  x?: number;
  y?: number;
  scale?: number;
  rotate?: number;
  speed?: number;
  offset?: number;
}

export function setupScrollMotion() {
  const allowed = matchMedia('(min-width: 701px) and (prefers-reduced-motion: no-preference)');
  const motions = new Map<HTMLElement, { stage: HTMLElement; motion: Motion }>();
  const nearby = new Set<HTMLElement>();
  let scheduled = 0;
  function draw() {
    scheduled = 0;
    if (!allowed.matches) return;
    for (const el of nearby) {
      const { stage, motion } = motions.get(el)!;
      const scale = stage.clientWidth / 1024;
      const top = el.getBoundingClientRect().top + window.scrollY;
      const distance = Math.max(
        0,
        window.scrollY - Math.max(0, top - innerHeight - (motion.offset ?? 0) * scale),
      );
      const extent = Math.max(100, Math.abs(motion.x ?? 0), Math.abs(motion.y ?? 0));
      const t = Math.min(1, (distance * (motion.speed ?? 0.3)) / (extent * scale));
      const eased = t * t * (3 - 2 * t);
      el.style.setProperty('--move-x', `${(motion.x ?? 0) * scale * eased}px`);
      el.style.setProperty('--move-y', `${(motion.y ?? 0) * scale * eased}px`);
      el.style.setProperty('--scale', String(1 + ((motion.scale ?? 100) / 100 - 1) * eased));
      el.style.setProperty('--rotate', `${(motion.rotate ?? 0) * eased}deg`);
    }
  }
  function schedule() {
    if (!scheduled && allowed.matches) scheduled = requestAnimationFrame(draw);
  }
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const el = entry.target as HTMLElement;
        if (entry.isIntersecting) nearby.add(el);
        else nearby.delete(el);
      }
      schedule();
    },
    { rootMargin: '90% 140%' },
  );
  document.querySelectorAll<HTMLElement>('.composition [data-motion]').forEach((el) => {
    const stage = el.closest<HTMLElement>('.composition');
    if (stage) {
      motions.set(el, { stage, motion: JSON.parse(el.dataset.motion!) });
      observer.observe(el);
    }
  });
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  allowed.addEventListener('change', schedule);
}
