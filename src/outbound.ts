/**
 * k9o-google-maps-geocoding — outbound Google Maps Platform operations behind
 * the credential seam.
 *
 * No code in this file reads, stores, decrypts or forwards a vendor
 * credential, and none puts one in a URL. Every request is handed to an
 * injected `AuthenticatedSender`, which mirrors the platform oracle verb
 * `authenticated_send(role, request)`: the extension builds the canonical
 * request (method, path-relative url with NON-SECRET query only, non-secret
 * headers); the platform attaches the credential inside its own boundary,
 * sends it to the destination the install binds (never one the extension
 * names) and returns only the downstream response.
 *
 * That verb is not extension-callable yet, and the platform has no
 * query-parameter injection primitive (see the manifest header: PENDING), so
 * the production default (`refusingSender`) refuses every call with
 * GOOGLE_MAPS_CREDENTIAL_BROKER_UNAVAILABLE. It performs no network I/O.
 *
 * Operations (all GET):
 *   forwardGeocode      /maps/api/geocode/json?address=
 *   reverseGeocode      /maps/api/geocode/json?latlng=
 *   placeAutocomplete   /maps/api/place/autocomplete/json?input=
 *   placeDetails        /maps/api/place/details/json?place_id=
 *   distanceMatrix      /maps/api/distancematrix/json?origins=&destinations=
 *   directions          /maps/api/directions/json?origin=&destination=
 */

import { GoogleMapsExtensionError, GOOGLE_MAPS_ERROR_CODE } from "./errors.ts";
import {
  sanitiseAddress,
  validateCoords,
  validateTravelMode,
  sanitisePlaceInput,
  validateMatrix,
  validateWaypoints,
} from "./validate.ts";

// ---------------------------------------------------------------------------
// Seam
// ---------------------------------------------------------------------------

/** Credential role the operator binds for Google Maps calls (issuer `google-maps-geocoding`, shape bearer; the platform places the key as the `key` query parameter). */
export const GOOGLE_MAPS_API_ROLE = "google-maps-api";

export type SenderRequest = {
  method: string;
  /**
   * Path-relative request target including the non-secret query (e.g.
   * `/maps/api/geocode/json?address=...`). The destination host is bound by
   * the install; a sender must ignore any host. The API key is NOT part of
   * this url: the platform adds it as the `key` query parameter.
   */
  url: string;
  headers?: Record<string, string>;
  body?: string;
};

export type SenderResponse = {
  status: number;
  headers: Record<string, string>;
  body: string;
};

/** Mirrors the oracle verb `authenticated_send(role, request)`. */
export interface AuthenticatedSender {
  send(role: string, request: SenderRequest): Promise<SenderResponse>;
}

/** Production default: refuses until the platform verb exists. */
export const refusingSender: AuthenticatedSender = {
  async send(): Promise<SenderResponse> {
    throw new GoogleMapsExtensionError(
      GOOGLE_MAPS_ERROR_CODE.CREDENTIAL_BROKER_UNAVAILABLE,
      "Google Maps calls require the platform's authenticated-send verb, which is not available yet. " +
        "No request was made.",
    );
  },
};

// ---------------------------------------------------------------------------
// Request + response mapping
// ---------------------------------------------------------------------------

const MAPS_PATH_PREFIX = "/maps/api";

async function mapsGet(
  sender: AuthenticatedSender,
  endpoint: string,
  params: Record<string, string>,
): Promise<Record<string, unknown>> {
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) query.set(k, v);
  const url = `${MAPS_PATH_PREFIX}/${endpoint}/json?${query.toString()}`;

  const res = await sender.send(GOOGLE_MAPS_API_ROLE, {
    method: "GET",
    url,
    headers: { Accept: "application/json" },
  });

  if (res.status === 429) {
    throw new GoogleMapsExtensionError(GOOGLE_MAPS_ERROR_CODE.API_RATE_LIMITED, "Google Maps API rate limit exceeded.");
  }
  if (res.status < 200 || res.status >= 300) {
    throw new GoogleMapsExtensionError(GOOGLE_MAPS_ERROR_CODE.API_KEY_INVALID, `Maps API HTTP ${res.status}`);
  }

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(res.body) as Record<string, unknown>;
  } catch {
    throw new GoogleMapsExtensionError(
      GOOGLE_MAPS_ERROR_CODE.API_ERROR,
      `Maps API returned a non-JSON response at GET /maps/api/${endpoint}/json`,
    );
  }
  const status = body["status"] as string | undefined;
  if (status === "REQUEST_DENIED") {
    throw new GoogleMapsExtensionError(GOOGLE_MAPS_ERROR_CODE.REQUEST_DENIED, "Maps API key lacks billing enabled.");
  }
  if (status === "OVER_QUERY_LIMIT") {
    throw new GoogleMapsExtensionError(GOOGLE_MAPS_ERROR_CODE.OVER_QUERY_LIMIT, "Google Maps daily quota exhausted.");
  }
  if (status === "ZERO_RESULTS") {
    throw new GoogleMapsExtensionError(GOOGLE_MAPS_ERROR_CODE.ZERO_RESULTS, "No results found for the given input.");
  }
  return body;
}

// ---------------------------------------------------------------------------
// Operations
// ---------------------------------------------------------------------------

export async function forwardGeocode(
  opts: { address: string; region?: string },
  sender: AuthenticatedSender = refusingSender,
): Promise<Record<string, unknown>> {
  const address = sanitiseAddress(opts.address);
  const region = (opts.region ?? "us").slice(0, 2);
  return mapsGet(sender, "geocode", { address, region });
}

export async function reverseGeocode(
  opts: { lat: number; lng: number },
  sender: AuthenticatedSender = refusingSender,
): Promise<Record<string, unknown>> {
  validateCoords(opts.lat, opts.lng);
  return mapsGet(sender, "geocode", { latlng: `${opts.lat},${opts.lng}` });
}

export async function placeAutocomplete(
  opts: { input: string; sessionToken?: string | undefined },
  sender: AuthenticatedSender = refusingSender,
): Promise<Record<string, unknown>> {
  const input = sanitisePlaceInput(opts.input);
  const params: Record<string, string> = { input };
  const token = opts.sessionToken?.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
  if (token) params["sessiontoken"] = token;
  return mapsGet(sender, "place/autocomplete", params);
}

export async function placeDetails(
  opts: { placeId: string },
  sender: AuthenticatedSender = refusingSender,
): Promise<Record<string, unknown>> {
  const placeId = opts.placeId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 256);
  if (!placeId) throw new Error("google-maps-geocoding: place_id is required.");
  return mapsGet(sender, "place/details", { place_id: placeId });
}

export async function distanceMatrix(
  opts: { origins: string[]; destinations: string[]; mode?: string; departureTime?: string | undefined },
  sender: AuthenticatedSender = refusingSender,
): Promise<Record<string, unknown>> {
  const mode = validateTravelMode(opts.mode ?? "driving");
  const origins = opts.origins.map(sanitiseAddress);
  const destinations = opts.destinations.map(sanitiseAddress);
  validateMatrix(origins, destinations);
  const params: Record<string, string> = {
    origins: origins.join("|"),
    destinations: destinations.join("|"),
    mode,
  };
  if (opts.departureTime) params["departure_time"] = opts.departureTime.slice(0, 32);
  return mapsGet(sender, "distancematrix", params);
}

export async function directions(
  opts: { origin: string; destination: string; waypoints?: string[] },
  sender: AuthenticatedSender = refusingSender,
): Promise<Record<string, unknown>> {
  const origin = sanitiseAddress(opts.origin);
  const destination = sanitiseAddress(opts.destination);
  const rawWaypoints = opts.waypoints ?? [];
  validateWaypoints(rawWaypoints);
  const waypoints = rawWaypoints.map(sanitiseAddress);
  const params: Record<string, string> = { origin, destination };
  if (waypoints.length > 0) params["waypoints"] = waypoints.join("|");
  return mapsGet(sender, "directions", params);
}
