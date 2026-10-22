(() => {
  const root = document.currentScript.parentElement;
  if (!root.dataset.expected) return;
  root.dataset.state = 'loading';
  root.setAttribute('aria-busy', 'true');
  const finish = () => {
    if (root.dataset.state === 'loading') root.dataset.state = 'recovered';
    root.removeAttribute('aria-busy');
    clearTimeout(timer);
  };
  const recover = () => { finish(); root.dispatchEvent(new Event('archive:loading-finish')); };
  const timer = setTimeout(recover, 15000);
  const click = event => {
    if (event.target.closest('[data-loading-continue]')) {
      recover();
      const main = document.getElementById('main-content');
      main?.focus({ preventScroll: true });
    }
  };
  const cleanup = () => {
    clearTimeout(timer);
    root.removeEventListener('click', click);
    root.removeEventListener('archive:loading-finish', finish);
    document.removeEventListener('astro:before-swap', leave);
    window.removeEventListener('pagehide', leave);
  };
  // BFCache can preserve the document after cleanup. Store usable content,
  // never a skeleton whose timer/listeners have already been disposed.
  const leave = () => { recover(); cleanup(); };
  root.addEventListener('click', click);
  root.addEventListener('archive:loading-finish', finish);
  document.addEventListener('astro:before-swap', leave, { once: true });
  window.addEventListener('pagehide', leave, { once: true });
})();
