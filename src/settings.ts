/**
 * Effective install settings for google-maps-geocoding.
 *
 * The platform offers no install-settings reader to an extension yet, so the spec default applies and no request value is read.
 * A caller decides what it sends, not what the install's configuration is, so a settings or flag key
 * in a request body changes nothing. Defaults are the documented feature-flag defaults.
 */

export interface GoogleMapsSettings {
  /** Emit the per-outbound-call audit event. */
  readonly auditApiCallsEnabled: boolean;
  /** Region bias when a request names none. */
  readonly defaultRegion: string;
  /** Travel mode when a request names none. */
  readonly distanceMatrixMode: string;
}

/** Spec defaults. */
export const SPEC_DEFAULT_SETTINGS: GoogleMapsSettings = Object.freeze({
  auditApiCallsEnabled: false,
  defaultRegion: "us",
  distanceMatrixMode: "driving",
});

/** The effective settings: the spec defaults until the platform exposes install settings. */
export function effectiveSettings(): GoogleMapsSettings {
  return SPEC_DEFAULT_SETTINGS;
}
