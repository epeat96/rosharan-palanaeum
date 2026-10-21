// Validation-only preload. Tests provide synthetic Torn transports explicitly;
// an accidental unmocked request fails before contacting the game service.
const networkFetch = globalThis.fetch;
globalThis.fetch = (input, options) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
  if (url.hostname === 'torn.com' || url.hostname.endsWith('.torn.com')) {
    return Promise.reject(new Error('External game network disabled during validation'));
  }
  return networkFetch(input, options);
};
