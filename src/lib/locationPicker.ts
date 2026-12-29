export type Pin = { lat: number; lng: number };
export type Place = Pin & { label: string };
export const defaultPin: Pin = { lat: -19, lng: 29.8 };
export function validPin(lat: unknown, lng: unknown): Pin | null {
  if (lat === null || lat === undefined || lng === null || lng === undefined ||
      (typeof lat !== 'number' && typeof lat !== 'string') ||
      (typeof lng !== 'number' && typeof lng !== 'string') ||
      String(lat).trim() === '' || String(lng).trim() === '') return null;
  const a = Number(lat), b = Number(lng);
  return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180
    ? { lat: a, lng: b } : null;
}
export function searchUrl(query: string): string {
  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.search = new URLSearchParams({ format: 'jsonv2', countrycodes: 'zw', limit: '5', q: query.trim() }).toString();
  return url.toString();
}
export function parsePlaces(value: unknown): Place[] {
  if (!Array.isArray(value)) return [];
  const result: Place[] = [];
  for (const row of value) {
    if (!row || typeof row !== 'object') continue;
    const p = validPin(row.lat, row.lon);
    if (p && typeof row.display_name === 'string' && row.display_name.trim()) {
      result.push({ ...p, label: row.display_name.trim() });
    }
    if (result.length === 5) break;
  }
  return result;
}
export function reverseUrl(pin: Pin): string {
  const url = new URL('https://nominatim.openstreetmap.org/reverse');
  url.search = new URLSearchParams({ format: 'jsonv2', zoom: '18', addressdetails: '1', lat: String(pin.lat), lon: String(pin.lng) }).toString();
  return url.toString();
}
export function suggestedAddress(value: unknown): string {
  if (!value || typeof value !== 'object') return '';
  const a = (value as { address?: Record<string, unknown> }).address;
  if (!a || typeof a !== 'object') return '';
  const fields = [a.house_number, a.road || a.pedestrian, a.suburb || a.neighbourhood || a.quarter,
    a.city || a.town || a.village || a.municipality];
  return [...new Set(fields.filter((v): v is string => typeof v === 'string' && !!v.trim()).map(v => v.trim()))].join(', ');
}
let nextLookup = 0;
// Explicit searches only; space requests to respect the public geocoder's rate limit.
export async function lookupPlace(url: string, signal: AbortSignal): Promise<unknown> {
  const start = Math.max(Date.now(), nextLookup);
  nextLookup = start + 1100;
  const wait = start - Date.now();
  if (wait > 0) await new Promise<void>(resolve => setTimeout(resolve, wait));
  if (signal.aborted) throw new Error('Lookup cancelled.');
  const response = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error('Location lookup unavailable.');
  return response.json();
}
