/**
 * Browser-direct city geocoding via Open-Meteo Geocoding API (CORS-enabled, no API key)
 * with built-in popular cities for quick-switching and offline fallback.
 */

export const POPULAR_CITIES = [
  { name: 'New York', admin1: 'New York', country: 'United States', countryCode: 'US', lat: 40.7128, lon: -74.006, timezone: 'America/New_York' },
  { name: 'San Francisco', admin1: 'California', country: 'United States', countryCode: 'US', lat: 37.7749, lon: -122.4194, timezone: 'America/Los_Angeles' },
  { name: 'Chicago', admin1: 'Illinois', country: 'United States', countryCode: 'US', lat: 41.8781, lon: -87.6298, timezone: 'America/Chicago' },
  { name: 'London', admin1: 'England', country: 'United Kingdom', countryCode: 'GB', lat: 51.5072, lon: -0.1276, timezone: 'Europe/London' },
  { name: 'Tokyo', admin1: 'Tokyo', country: 'Japan', countryCode: 'JP', lat: 35.6762, lon: 139.6503, timezone: 'Asia/Tokyo' },
  { name: 'Oslo', admin1: 'Oslo', country: 'Norway', countryCode: 'NO', lat: 59.9139, lon: 10.7522, timezone: 'Europe/Oslo' },
  { name: 'Berlin', admin1: 'Berlin', country: 'Germany', countryCode: 'DE', lat: 52.52, lon: 13.405, timezone: 'Europe/Berlin' },
  { name: 'Sydney', admin1: 'New South Wales', country: 'Australia', countryCode: 'AU', lat: -33.8688, lon: 151.2093, timezone: 'Australia/Sydney' },
];

export async function searchLocations(query) {
  const q = (query || '').trim();
  if (!q) return POPULAR_CITIES;

  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=8&language=en&format=json`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) throw new Error(`Geocoding HTTP ${res.status}`);
    const data = await res.json();
    return (data.results || []).map((r) => ({
      name: r.name,
      admin1: r.admin1 || '',
      country: r.country || '',
      countryCode: r.country_code || '',
      lat: r.latitude,
      lon: r.longitude,
      timezone: r.timezone || 'auto',
    }));
  } catch {
    const lower = q.toLowerCase();
    return POPULAR_CITIES.filter(
      (c) =>
        c.name.toLowerCase().includes(lower) ||
        c.country.toLowerCase().includes(lower) ||
        c.admin1.toLowerCase().includes(lower),
    );
  }
}
