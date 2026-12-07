/**
 * Input validation / sanitisation for google-maps-geocoding.
 * Anti-injection: validate user-provided strings before URL composition.
 */

/** Safe address string: strip control chars, cap length, reject empty. */
export function sanitiseAddress(address: string): string {
  const trimmed = address.trim().replace(/[\x00-\x1F\x7F]/g, "").slice(0, 500);
  if (!trimmed) throw new Error("google-maps-geocoding: address must not be empty.");
  return trimmed;
}

/** Validate lat/lng bounds. */
export function validateCoords(lat: number, lng: number): void {
  if (lat < -90 || lat > 90) throw new Error(`google-maps-geocoding: latitude ${lat} out of range [-90, 90].`);
  if (lng < -180 || lng > 180) throw new Error(`google-maps-geocoding: longitude ${lng} out of range [-180, 180].`);
}

/** Validate travel mode is a known Directions/Matrix value. */
const VALID_MODES = new Set(["driving", "walking", "transit", "bicycling"]);
export function validateTravelMode(mode: string): string {
  if (!VALID_MODES.has(mode)) throw new Error(`google-maps-geocoding: unknown travel mode "${mode}".`);
  return mode;
}

/** Place autocomplete input: min 2 chars, cap length. */
export function sanitisePlaceInput(input: string): string {
  const trimmed = input.trim().replace(/[\x00-\x1F\x7F]/g, "").slice(0, 200);
  if (trimmed.length < 2) throw new Error("google-maps-geocoding: autocomplete input must be at least 2 characters.");
  return trimmed;
}

/** Distance matrix: max 10 origins and 10 destinations. */
export function validateMatrix(origins: string[], destinations: string[]): void {
  if (origins.length === 0 || origins.length > 10)
    throw new Error("google-maps-geocoding: origins must be 1–10 entries.");
  if (destinations.length === 0 || destinations.length > 10)
    throw new Error("google-maps-geocoding: destinations must be 1–10 entries.");
}

/** Directions waypoints: max 25. */
export function validateWaypoints(waypoints: string[]): void {
  if (waypoints.length > 25)
    throw new Error("google-maps-geocoding: maximum 25 waypoints per Directions request.");
}
