/** One active import + one progress viewer share Torn's 60-request sliding minute.
 * Ten 3-request pages + six fresh polls use 36, leaving 24 for fresh shell/control
 * proofs and worker credential refresh. Keep the stage transition pause too;
 * zero-latency upstream responses must not add another first-page burst.
 */
export const IMPORT_PAGE_PAUSE_MS = 6_000;
export const IMPORT_POLL_INTERVAL_MS = 10_000;
