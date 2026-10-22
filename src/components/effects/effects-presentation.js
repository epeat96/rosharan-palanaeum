// A small same-origin classic script runs before paint, independently of island hydration.
(() => {
  let choice = 'off';
  try {
    const key = document.currentScript?.getAttribute('data-effects-key');
    if (key && localStorage.getItem(key) === 'on') choice = 'on';
  } catch { /* Blocked storage keeps the initial presentation still. */ }
  document.documentElement.dataset.effectsChoice = choice;
})();
