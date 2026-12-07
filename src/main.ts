/**
 * k9o-google-maps-geocoding — main entry point.
 *
 * Install / configure handling is RETIRED: no
 * extension holds a vendor credential, at install, at rest or at use. The GCP
 * API key is bound and attached by the platform; that authenticated-send verb
 * is not extension-callable yet, so every Maps call refuses with
 * GOOGLE_MAPS_CREDENTIAL_BROKER_UNAVAILABLE (see outbound.ts).
 *
 * Registers BFF handlers for:
 *   POST /geocode/forward       address → lat/lng + components
 *   POST /geocode/reverse       lat/lng → formatted address
 *   POST /places/autocomplete   type-ahead address suggestions
 *   POST /places/details        full place metadata by place_id
 *   POST /distance-matrix       travel-time + distance grid
 *   POST /directions            turn-by-turn route with optional waypoints
 */

import type { BffNamespace, DispatchContext, ExtensionClient } from "@k9o/extension-runtime";
import { GoogleMapsExtensionError, GOOGLE_MAPS_ERROR_CODE } from "./errors.ts";
import { effectiveSettings, type GoogleMapsSettings } from "./settings.ts";
import { sanitiseAddress, validateCoords } from "./validate.ts";
import {
  forwardGeocode,
  reverseGeocode,
  placeAutocomplete,
  placeDetails,
  distanceMatrix,
  directions,
  refusingSender,
  type AuthenticatedSender,
} from "./outbound.ts";

export {
  forwardGeocode,
  reverseGeocode,
  placeAutocomplete,
  placeDetails,
  distanceMatrix,
  directions,
  refusingSender,
  GOOGLE_MAPS_API_ROLE,
  type AuthenticatedSender,
  type SenderRequest,
  type SenderResponse,
} from "./outbound.ts";

/** Why every credential-handling entry point refuses. */
export const RETIRED_MESSAGE =
  "Google Maps install is retired until the platform's credential service is available. An extension may not hold a vendor API key, so the key is bound and attached by the platform, which does not offer authenticated send to extensions yet (ruling 2026-10-10).";

/** Retired: refuses. See RETIRED_MESSAGE. */
export async function install(..._args: unknown[]): Promise<never> {
  throw new GoogleMapsExtensionError(GOOGLE_MAPS_ERROR_CODE.CREDENTIAL_BROKER_UNAVAILABLE, RETIRED_MESSAGE);
}

/** Retired: refuses. See RETIRED_MESSAGE. */
export async function configure(..._args: unknown[]): Promise<never> {
  throw new GoogleMapsExtensionError(GOOGLE_MAPS_ERROR_CODE.CREDENTIAL_BROKER_UNAVAILABLE, RETIRED_MESSAGE);
}

/** Retired: nothing is held, so there is nothing to clear. */
export function uninstall(): void {}

type Host = Pick<ExtensionClient, "bff" | "audit">;
type Body = Record<string, unknown> | null;

type RouteHandler = (req: { body?: unknown }) => Promise<{ status: number; body: unknown }>;

/** The routes this package serves. */
export const ROUTE_PATHS = ["/geocode/forward", "/geocode/reverse", "/places/autocomplete", "/places/details", "/distance-matrix", "/directions"] as const;

/**
 * Build the route handlers over one client. Nothing is registered and no client is created here, so importing this module has no
 * side effects: `registerHandlers` binds one client (tests inject a fake client and a fake sender) and `registerRoutes` builds a
 * client per request, which is what the sandbox needs (the plugin token rides each frame, so a load-time client goes stale).
 */
export function buildHandlers(k9o: Pick<Host, "audit">, sender: AuthenticatedSender = refusingSender, settings: GoogleMapsSettings = effectiveSettings()): Record<string, RouteHandler> {
  const routes: Record<string, RouteHandler> = {};
  const route = (path: string, handler: RouteHandler): void => {
    routes[path] = handler;
  };
  const audited = async (_body: Body, op: string): Promise<void> => {
    if (settings.auditApiCallsEnabled) {
      await k9o.audit.emit("extension.google-maps-geocoding.api.called", { op });
    }
  };

  route("/geocode/forward", async (req) => {
    const body = req.body as Body;
    const address = typeof body?.["address"] === "string" ? body["address"] : "";
    const region = typeof body?.["region"] === "string" ? body["region"].slice(0, 2) : settings.defaultRegion;

    const clean = sanitiseAddress(address);

    const result = await forwardGeocode({ address: clean, region }, sender);
    await audited(body, "forward_geocode");
    return { status: 200, body: result };
  });

  route("/geocode/reverse", async (req) => {
    const body = req.body as Body;
    const lat = typeof body?.["lat"] === "number" ? body["lat"] : NaN;
    const lng = typeof body?.["lng"] === "number" ? body["lng"] : NaN;
    if (Number.isNaN(lat) || Number.isNaN(lng)) return { status: 400, body: { error: "lat and lng are required numbers." } };
    validateCoords(lat, lng);

    const result = await reverseGeocode({ lat, lng }, sender);
    await audited(body, "reverse_geocode");
    return { status: 200, body: result };
  });

  route("/places/autocomplete", async (req) => {
    const body = req.body as Body;
    const input = typeof body?.["input"] === "string" ? body["input"] : "";
    const sessionToken = typeof body?.["session_token"] === "string" ? body["session_token"] : undefined;

    const result = await placeAutocomplete({ input, sessionToken }, sender);
    await audited(body, "place_autocomplete");
    return { status: 200, body: result };
  });

  route("/places/details", async (req) => {
    const body = req.body as Body;
    const raw = typeof body?.["place_id"] === "string" ? body["place_id"] : "";
    const placeId = raw.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 256);
    if (!placeId) return { status: 400, body: { error: "place_id is required." } };

    const result = await placeDetails({ placeId }, sender);
    await audited(body, "place_details");
    return { status: 200, body: result };
  });

  route("/distance-matrix", async (req) => {
    const body = req.body as Body;
    const origins = Array.isArray(body?.["origins"]) ? (body["origins"] as string[]) : [];
    const destinations = Array.isArray(body?.["destinations"]) ? (body["destinations"] as string[]) : [];
    const mode = typeof body?.["mode"] === "string" ? body["mode"] : settings.distanceMatrixMode;
    const departureTime = typeof body?.["departure_time"] === "string" ? body["departure_time"] : undefined;

    const result = await distanceMatrix({ origins, destinations, mode, departureTime }, sender);
    await audited(body, "distance_matrix");
    return { status: 200, body: result };
  });

  route("/directions", async (req) => {
    const body = req.body as Body;
    const origin = typeof body?.["origin"] === "string" ? body["origin"] : "";
    const destination = typeof body?.["destination"] === "string" ? body["destination"] : "";
    const waypoints = Array.isArray(body?.["waypoints"]) ? (body["waypoints"] as string[]) : [];

    const result = await directions({ origin, destination, waypoints }, sender);
    await audited(body, "directions");
    return { status: 200, body: result };
  });

  return routes;
}

/** Bind one client's routes on its own `bff`. For tests; the sandbox uses `registerRoutes`. */
export function registerHandlers(k9o: Host, sender: AuthenticatedSender = refusingSender, settings?: GoogleMapsSettings): void {
  for (const [path, handler] of Object.entries(buildHandlers(k9o, sender, settings))) k9o.bff.handle(path, (req) => handler(req) as never);
}

/** Register the routes on a `bff` namespace, building the callback client (and, given a function, the sender) from each request's dispatch context. */
export function registerRoutes(
  bff: BffNamespace,
  clientFor: (ctx: DispatchContext) => Pick<Host, "audit">,
  sender: AuthenticatedSender | ((ctx: DispatchContext) => AuthenticatedSender) = refusingSender,
  settings?: GoogleMapsSettings,
): void {
  for (const path of ROUTE_PATHS) {
    bff.handle(path, (req, ctx) => buildHandlers(clientFor(ctx), typeof sender === "function" ? sender(ctx) : sender, settings)[path]!(req) as never);
  }
}
