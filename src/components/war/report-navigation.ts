/** Only explicit user navigation calls this; permission refresh and polling never do. */
export function navigateWarSection(id: string): boolean {
  if (typeof document === 'undefined') return false;
  const target = document.getElementById(id);
  if (!target) return false;
  // Saved history is a native disclosure. Open it before focus/scroll.
  const disclosure = target.tagName === 'DETAILS' ? target as HTMLDetailsElement : target.closest('details');
  if (disclosure) disclosure.open = true;
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const smooth = document.documentElement.dataset.effectsMotion === 'on' && !reduced;
  target.focus({ preventScroll: true });
  target.scrollIntoView({ behavior: smooth ? 'smooth' : 'instant', block: 'start' });
  return true;
}
