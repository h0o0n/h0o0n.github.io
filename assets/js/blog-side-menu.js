(() => {
  'use strict';
  const toggle = document.getElementById('blog-menu-toggle');
  const panel = document.getElementById('blog-side-menu');
  if (!toggle || !panel) return;
  const closeButton = panel.querySelector('.blog-menu-close');
  const desktop = matchMedia('(hover: hover) and (pointer: fine) and (min-width: 768px)');
  const calculator = document.getElementById('calculator');
  let mode = null;
  let onEdge = false;

  function setMenu(next, returnFocus = false) {
    // A preview never takes focus. Explicit open moves focus into the menu.
    if (next === 'preview' && mode) return;
    mode = next;
    panel.hidden = !next;
    toggle.setAttribute('aria-expanded', String(Boolean(next)));
    if (next === 'explicit') closeButton.focus();
    if (!next && returnFocus) toggle.focus();
  }

  toggle.hidden = false;
  toggle.addEventListener('click', () => {
    if (mode === 'explicit') setMenu(null, true);
    else setMenu('explicit');
  });
  closeButton.addEventListener('click', () => setMenu(null, true));
  document.addEventListener('pointermove', (event) => {
    if (!desktop.matches || event.pointerType !== 'mouse') return;
    const atEdge = event.clientX >= 0 && event.clientX <= 8;
    if (!onEdge && atEdge && !mode) setMenu('preview');
    onEdge = atEdge;
    if (mode === 'preview' && event.clientX > panel.getBoundingClientRect().right &&
        !panel.contains(document.activeElement)) setMenu(null);
  });
  document.addEventListener('pointerdown', (event) => {
    if (mode && !panel.contains(event.target) && !toggle.contains(event.target)) setMenu(null);
  });
  panel.addEventListener('focusout', (event) => {
    if (mode === 'preview' && !panel.contains(event.relatedTarget)) setMenu(null);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && mode) setMenu(null, panel.contains(document.activeElement));
  });
  desktop.addEventListener('change', () => {
    onEdge = false;
    if (mode === 'preview') setMenu(null, panel.contains(document.activeElement));
  });

  document.querySelectorAll('[data-home-calculator]').forEach((link) => {
    link.addEventListener('click', (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
          event.shiftKey || event.altKey) return;
      setMenu(null);
      // On other blog pages let the normal link return to the home page.
      // On home handle a second click even when the hash has not changed.
      if (!calculator) return;
      event.preventDefault();
      if (location.hash !== '#calculator') history.pushState(null, '', '#calculator');
      calculator.open = true;
      calculator.querySelector('summary')?.focus({ preventScroll: true });
      calculator.scrollIntoView({ block: 'start', behavior: 'auto' });
    });
  });
})();
