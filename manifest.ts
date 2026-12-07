/**
 * k9o-google-maps-geocoding — location intelligence Circuit connector.
 *
 * Forward + reverse geocoding, Places autocomplete + details, Distance
 * Matrix, Directions. WASM runtime. Nothing is stored: every lookup goes to the
 * vendor per call (an address-keyed cache has no subject).
 *
 * This package holds NO vendor credential. `requires` declares the role `google-maps-api` (issuer
 * `google-maps-geocoding`, shape `bearer`, host `maps.googleapis.com`). Google reads the key only from the `key` query parameter
 * (the registry records the live check that `x-goog-api-key` is not read on this host), so the platform places `key` on the URL
 * that goes out, from its issuer registry; the install screen says the key travels in the URL. The extension sends a path and its
 * own non-secret query only (src/route-sender.ts, built per request in src/background.ts) and never holds, builds or places the
 * key. Every operation (forwardGeocode, reverseGeocode, placeAutocomplete, placeDetails, distanceMatrix, directions; all GET under
 * /maps/api/) sends under this role.
 *
 * No `hooks` declared. The routes are served by the sandbox function `bff` (src/background.ts), named as runtime_api.function.
 *
 * No schema and no tables: nothing is persisted, so there is no personal_data and no tables grant.
 */

import type { Manifest, Permission, FeatureFlagDeclaration } from "@k9o/extension-manifest";
import { MANIFEST_VERSION_V2_LAUNCH } from "@k9o/extension-manifest";

type SecretsPermission = {
  readonly resource: "secrets";
  readonly action: "read";
  readonly qualifier: string;
};

type ExtendedPermission = Permission | SecretsPermission;

type GoogleMapsManifest = Omit<Manifest, "permissions"> & {
  readonly permissions: readonly ExtendedPermission[];
  readonly feature_flags?: readonly FeatureFlagDeclaration[];
};

export const manifest: GoogleMapsManifest = {
  manifest_version: MANIFEST_VERSION_V2_LAUNCH,
  slug: "google-maps-geocoding",
  name: "Google Maps Geocoding",
  version: "1.2.0",

  publisher: {
    name: "Kilimanjaro",
    url: "https://kilimanjaro.dev"
  },

  description:
    "Google Maps Geocoding: forward/reverse geocoding, Places autocomplete, Distance Matrix, and Directions for Pathmaker workflows — GCP API key required.",

  permissions: [{ domain: "egress", action: "authenticated_send", qualifier: ["google-maps-api"] }],

  requires: [
    {
      role: "google-maps-api",
      issuer: "google-maps-geocoding",
      shape: "bearer",
      destination_hosts: ["maps.googleapis.com"],
    },
  ],

  surfaces: {
    console: null,
    runtime_api: { function: "bff" },
    background_logic: {
      runtime_tier: "wasm",
      functions: [
        {
          name: "bff",
          runtime: "bun",
          tier: "sandbox",
          entry_point: "src/background.ts",
          description: "Serves the geocoding, places, distance-matrix and directions routes.",
        },
      ],
    },
  },

  feature_flags: [
    {
      key: "audit_api_calls_enabled",
      default: false,
      description: "Emit `extension.google-maps-geocoding.api.called` audit events per outbound call.",
      scope: "project",
    },
  ] satisfies readonly FeatureFlagDeclaration[],

  attribution: {
    built_by: "kilimanjaro",
    function_category: "data-enrichment",
  },

};
