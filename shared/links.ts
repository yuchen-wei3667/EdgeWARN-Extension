/** The public EdgeWARN site. Its host permission is granted at install; any other address is asked for on save. */
export const PUBLIC_SERVER = 'https://edgewarn.ashk3000.com';

/** The origin of a typed server address, or null when it is not an http(s) address. */
export function normalizeServer(input: string): string | null {
  const text = input.trim();
  const local = /^(localhost|127\.|\[::1\])/i.test(text);
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `${local ? 'http' : 'https'}://${text}`);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin : null;
  } catch {
    return null;
  }
}

export function dashboardUrl(server: string, location: { lat: number; lon: number } | null): string {
  if (!location) return `${server}/dashboard`;
  return `${server}/dashboard?location=${location.lat.toFixed(4)},${location.lon.toFixed(4)}`;
}

/** The alert on the map. The location is there for when the map can't find the alert: it still opens in the right place. */
export function alertUrl(server: string, alertId: string, location: { lat: number; lon: number } | null): string {
  const view = location ? `&lat=${location.lat.toFixed(4)}&lon=${location.lon.toFixed(4)}&zoom=8` : '';
  return `${server}/interactive-map?alertId=${encodeURIComponent(alertId)}${view}`;
}
