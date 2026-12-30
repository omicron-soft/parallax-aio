/** Starts connecting Google for Search Console and comes back to the current page. */
export function connectGoogle(returnTo?: string): void {
  const path = returnTo ?? `${window.location.pathname}${window.location.search}`;
  // A full page load on purpose: the route answers with a redirect to Google.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign(`/api/google/connect?returnTo=${encodeURIComponent(path)}`);
}
