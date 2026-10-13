// Inject only into the disposable port-4507 preview, after initial hydration.
(() => {
  if (location.origin !== 'http://127.0.0.1:4507') throw new Error('Fixture is restricted to port 4507');
  const originalFetch = window.fetch.bind(window);
  const report = {
    meta: { ourFactionId: 123, opposingFactionName: 'Fixture faction', factionMeanValidScore: 0, totalDefensiveHosps: 0, totalDefensiveRevives: 0, totalOffensiveRevives: 0 },
    attacks: { total: 1, totalValid: 1, totalInvalid: 0, inside: 1, validOutside: 0, invalidOutside: 0, uniqueAttackers: 1, members: [], raw: [{ started: 1772328600, attacker_name: 'Fixture member', category: 'Ranked war', result: 'Hospitalized', chain: 1, respect_gain: 1 }] },
    revives: { total: 1, successful: 1, failed: 0, uniqueRevivers: 1, members: [], raw: [{ timestamp: 1772335800, reviver_name: 'Fixture reviver', target_name: 'Fixture target', target_faction_name: 'Fixture faction', result: 'success', success_chance: 95 }] },
  };
  window.warControlsRequests = [];
  window.fetch = async (input, options) => {
    const url = new URL(typeof input === 'string' ? input : input.url, location.href);
    if (url.hostname === 'api.torn.com') throw new Error('Torn network access disabled in fixture');
    if (url.pathname.includes('/api/')) {
      window.warControlsRequests.push({ url: url.pathname + url.search, method: options?.method || 'GET', body: options?.body });
      const data = url.pathname.endsWith('/users/me') ? { can_manage_reports: true }
        : url.pathname.endsWith('/get-war-times') ? { start: 1772323200, end: 1772409599, warResult: 'victory' }
        : url.pathname.endsWith('/reports') ? []
        : url.pathname.endsWith('/report') ? report : { inserted: 0, ok: true };
      return new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return originalFetch(input, options);
  };
  // Inspect the owned UI without submitting authentication or using an account.
  document.querySelector('astro-island[component-url*="AuthGate"]')?.remove();
  return 'Disposable API fixture installed; authentication overlay removed for visual inspection.';
})()
