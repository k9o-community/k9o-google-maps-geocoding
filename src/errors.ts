/**
 * GOOGLE_MAPS_* extension-typed-binding error codes per spec.
 * Rule 1: extension namespace only, not the platform's own error namespace.
 * Rule 2: SCREAMING_SNAKE slug prefix (GOOGLE_MAPS_*).
 *
 * Platform errors (K9O_UNAUTHORIZED, K9O_FORBIDDEN, K9O_BFF_INTERNAL_ERROR)
 * are substrate-emitted and NOT redeclared here.
 */

export const GOOGLE_MAPS_ERROR_CODE = {
  /** GCP API key rejected by Maps Platform. */
  API_KEY_INVALID: "GOOGLE_MAPS_API_KEY_INVALID",

  /** Per-second or daily quota exceeded. */
  API_RATE_LIMITED: "GOOGLE_MAPS_API_RATE_LIMITED",

  /** Address string was not geocodable — not an API error; address simply not found. */
  ZERO_RESULTS: "GOOGLE_MAPS_ZERO_RESULTS",

  /** API key lacks Maps Platform billing enabled on the GCP project. */
  REQUEST_DENIED: "GOOGLE_MAPS_REQUEST_DENIED",

  /** Daily request quota exhausted for the GCP API key. */
  OVER_QUERY_LIMIT: "GOOGLE_MAPS_OVER_QUERY_LIMIT",

  /** Maps API answered with a body that is not JSON. */
  API_ERROR: "GOOGLE_MAPS_API_ERROR",

  /** The platform's authenticated-send verb is not extension-callable yet; no request was made. */
  CREDENTIAL_BROKER_UNAVAILABLE: "GOOGLE_MAPS_CREDENTIAL_BROKER_UNAVAILABLE",
} as const;

export type GoogleMapsErrorCode =
  (typeof GOOGLE_MAPS_ERROR_CODE)[keyof typeof GOOGLE_MAPS_ERROR_CODE];

export const GOOGLE_MAPS_ERROR_HTTP_STATUS: Record<GoogleMapsErrorCode, number> = {
  GOOGLE_MAPS_API_KEY_INVALID: 401,
  GOOGLE_MAPS_API_RATE_LIMITED: 429,
  GOOGLE_MAPS_ZERO_RESULTS: 404,
  GOOGLE_MAPS_REQUEST_DENIED: 403,
  GOOGLE_MAPS_OVER_QUERY_LIMIT: 429,
  GOOGLE_MAPS_API_ERROR: 502,
  GOOGLE_MAPS_CREDENTIAL_BROKER_UNAVAILABLE: 503,
};

export class GoogleMapsExtensionError extends Error {
  readonly code: GoogleMapsErrorCode;
  readonly httpStatus: number;
  /** The platform's status and code on a refused authenticated send; never a message or a request value. */
  readonly details?: Record<string, unknown>;
  constructor(code: GoogleMapsErrorCode, message: string, options?: { cause?: unknown; details?: Record<string, unknown> }) {
    super(message, { cause: options?.cause });
    this.name = "GoogleMapsExtensionError";
    this.code = code;
    this.httpStatus = GOOGLE_MAPS_ERROR_HTTP_STATUS[code];
    if (options?.details !== undefined) this.details = options.details;
  }
}
