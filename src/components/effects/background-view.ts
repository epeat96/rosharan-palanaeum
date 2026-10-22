type HiddenState = { inert: boolean; ariaHidden: string | null };

/** Transient document state. Hidden nodes keep their layout and exact prior accessibility state. */
export function mountBackgroundView(host: HTMLElement): () => void {
  const doc = host.ownerDocument;
  const win = doc.defaultView;
  const openElement = host.querySelector<HTMLButtonElement>('[data-background-open]');
  const restoreElement = host.querySelector<HTMLButtonElement>('[data-background-restore]');
  if (!win || !openElement || !restoreElement) return () => {};
  const open = openElement;
  const restore = restoreElement;
  const slot = doc.querySelector<HTMLElement>('[data-background-view-slot]');
  slot?.append(open);
  open.hidden = false;
  if (!slot) open.classList.add('background-view-fallback');
  let active = false;
  let previousFocus: HTMLElement | null = null;
  let scroll = { left: 0, top: 0 };
  const hidden = new Map<HTMLElement, HiddenState>();
  const root = doc.documentElement;
  function modalOpen() { return !!doc.querySelector('dialog[open]'); }
  function notify() { doc.dispatchEvent(new Event('backgroundviewchange')); }
  function hideChrome() {
    for (const child of doc.body.children) {
      if (!(child instanceof HTMLElement) || child === host || child.matches('.archive-backdrop, script, style, link')) continue;
      if (hidden.has(child)) continue;
      hidden.set(child, { inert: child.inert, ariaHidden: child.getAttribute('aria-hidden') });
      child.inert = true;
      child.setAttribute('aria-hidden', 'true');
      child.setAttribute('data-background-ui-hidden', '');
    }
  }
  function exit(focus = true) {
    if (!active) return;
    active = false;
    observer.disconnect();
    delete root.dataset.backgroundView;
    for (const [element, state] of hidden) {
      element.inert = state.inert;
      if (state.ariaHidden === null) element.removeAttribute('aria-hidden');
      else element.setAttribute('aria-hidden', state.ariaHidden);
      element.removeAttribute('data-background-ui-hidden');
    }
    hidden.clear();
    restore.hidden = true;
    open.hidden = false;
    notify();
    if (focus && previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    win!.scrollTo({ ...scroll, behavior: 'instant' });
  }
  // Covers late hydrated islands, notices, and modal consent opened by another tab.
  const observer = new MutationObserver(() => {
    if (!active) return;
    if (modalOpen()) exit(false);
    else hideChrome();
  });
  function enter() {
    // A native modal remains top-layer and cannot safely be hidden by inert ancestors.
    if (active || modalOpen() || doc.querySelector('.effects-experience[data-effects-ready="false"]')) return;
    previousFocus = doc.activeElement instanceof HTMLElement ? doc.activeElement : open;
    scroll = { left: win!.scrollX, top: win!.scrollY };
    active = true;
    root.dataset.backgroundView = 'on';
    restore.hidden = false;
    restore.focus({ preventScroll: true });
    open.hidden = true;
    hideChrome();
    observer.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] });
    notify();
  }
  function keydown(event: KeyboardEvent) {
    if (!active) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); exit(); }
    else if (event.key === 'Tab') { event.preventDefault(); restore.focus({ preventScroll: true }); }
  }
  const restoreClick = () => exit();
  open.addEventListener('click', enter);
  restore.addEventListener('click', restoreClick);
  doc.addEventListener('keydown', keydown, true);
  return () => {
    exit(); observer.disconnect();
    open.removeEventListener('click', enter); restore.removeEventListener('click', restoreClick);
    doc.removeEventListener('keydown', keydown, true);
    // Remove the moved trigger from the live header, retaining it for a later
    // reconnect of the same element (for example, a persisted navigation shell).
    open.hidden = true; host.append(open);
  };
}
