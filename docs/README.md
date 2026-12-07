# Google Maps Geocoding

Google Maps Geocoding exposes six routes that forward-geocode an address, reverse-geocode a coordinate pair, suggest places while a user types, read a place by id, compute a travel-time grid and compute a route, all through the Google Maps Platform web services. The extension builds each Google Maps request and hands it to the platform's authenticated sender under the role `google-maps-api`; it never holds the Google API key.

## Contents

1. [Quick start](#1-quick-start)
2. [What it does and does not do](#2-what-it-does-and-does-not-do)
3. [Requirements](#3-requirements)
4. [Install and configure](#4-install-and-configure)
5. [Troubleshooting](#5-troubleshooting)
6. [What it stores and where it sends data](#6-what-it-stores-and-where-it-sends-data)
7. [Limits](#7-limits)
8. [Placeholders](#8-placeholders)
9. [Where to go next](#9-where-to-go-next)

## 1. Quick start

Before you start, you need the extension installed, a Google API key bound to the role `google-maps-api` and a token the gateway accepts for its routes. There is no SDK method for these routes; call them over HTTP.

Illustrative: shows the shape of the call. Replace the placeholders for your project.

```sh
curl -i -X POST "<gateway-url>/@<project-slug>/extensions/google-maps-geocoding/api/google-maps-geocoding/geocode/forward" \
  -H "Authorization: Bearer $K9O_OPERATOR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
  "address": "<street-address>"
}'
```

The longer example is [forward-geocode.sh](snippets/illustrative/forward-geocode.sh).

## 2. What it does and does not do

Google Maps Geocoding:

- Serves six `POST` routes: `/geocode/forward`, `/geocode/reverse`, `/places/autocomplete`, `/places/details`, `/distance-matrix` and `/directions`. One sandbox function, `bff`, serves all six.
- Validates and cleans each input before it builds a request (lengths, ranges, allowed characters; section 7).
- Builds a path-relative `GET` request under `/maps/api/` with the non-secret query, and hands it to the platform's authenticated sender under the role `google-maps-api`.
- Returns the parsed Google Maps response body unchanged when Google answers with a status other than `REQUEST_DENIED`, `OVER_QUERY_LIMIT` or `ZERO_RESULTS`.
- Maps `ZERO_RESULTS`, `REQUEST_DENIED` and `OVER_QUERY_LIMIT` in the Google body, an HTTP 429, any other non-2xx status and a non-JSON body to the error codes in section 5 and the [API reference](api-reference.md#7-errors).

Google Maps Geocoding does not:

- Hold a Google API key, accept one in a request or put one in a URL. A `key` or `api_key` in a request body is ignored.
- Complete a call when the platform's authenticated send does not complete. The call returns `503 GOOGLE_MAPS_CREDENTIAL_BROKER_UNAVAILABLE`.
- Cache or store any result. It has no table.
- Read settings from the install or from a request. The defaults in section 4 always apply, and an `audit_api_calls_enabled` in a request body changes nothing.
- Write the audit event `extension.google-maps-geocoding.api.called`. It is off by default and nothing turns it on.
- Have `/hooks/*` routes, a webhook ingress, an event subscription, a schedule, a Console page or a settings dashboard. `install` and `configure` in the package always refuse, and no route calls them.
- Optimise routes, geocode in batches, validate that an address is deliverable or call another extension.

### Routes

The routes are served at `<gateway-url>/@<project-slug>/extensions/google-maps-geocoding/api/google-maps-geocoding<path>`. Every route is a `POST` with a JSON body.

| Route | What it does |
|---|---|
| `/geocode/forward` | Address to coordinates and components |
| `/geocode/reverse` | Coordinates to addresses |
| `/places/autocomplete` | Suggestions for typed text |
| `/places/details` | Details of one place id |
| `/distance-matrix` | Travel time and distance grid |
| `/directions` | Route with up to 25 waypoints |

The full request and response of each route is in the [API reference](api-reference.md).

## 3. Requirements

- A project with the extension installed and consent given for the permissions in section 4.
- A token the gateway accepts for the extension's runtime API in the project. The code does not state which role a route needs; the gateway applies its own rule for the runtime API.
- A Google Cloud project with the Maps Platform web services enabled and billing on, and an API key for it, bound by the operator to the role `google-maps-api` (issuer `google-maps-geocoding`, shape `bearer`, host `maps.googleapis.com`). The extension never reads the key.

The extension declares no scope, Vault secret or plan feature of its own.

## 4. Install and configure

Permissions the install asks you to consent to:

| Permission | Why |
|---|---|
| Authenticated send for the role `google-maps-api` (`egress.authenticated_send`) | Every Google Maps request is sent through the platform under this role. |

Runtime API, declared in the manifest:

| Field | Value |
|---|---|
| Function | `bff` (runtime `bun`, tier `sandbox`, entry point `src/background.ts`) |
| Console surface | none |

Settings. The manifest declares one feature flag, scope `project`. The code holds two more fixed values. The extension reads no install setting, so the default below is the value in force.

| Name | Type | Default | Effect of the default |
|---|---|---|---|
| `audit_api_calls_enabled` | boolean | `false` | No `extension.google-maps-geocoding.api.called` event is written. |
| `default_region` | string | `us` | Used as the region of a forward geocode whose body has no `region`. Not a manifest flag. |
| `distance_matrix_mode` | string | `driving` | Used as the mode of a distance matrix whose body has no `mode`. Not a manifest flag. |

`region` and `mode` are also request fields (section 2). They are inputs to one call, not settings of the install.

## 5. Troubleshooting

| You see | Cause | Fix |
|---|---|---|
| `503 GOOGLE_MAPS_CREDENTIAL_BROKER_UNAVAILABLE` | The platform's authenticated send did not complete. No Google response was received. | Check the binding of the role `google-maps-api`, then retry. |
| `400` with `{ "error": "lat and lng are required numbers." }` | `/geocode/reverse` got a `lat` or `lng` that is not a JSON number. | Send both as numbers. |
| `400` with `{ "error": "place_id is required." }` | `place_id` is missing or has no allowed character left after cleaning. | Send the place id string. |
| An error whose message starts `google-maps-geocoding:` | An input failed validation: empty address, latitude or longitude out of range, autocomplete input under 2 characters, unknown travel mode, more than 10 origins or destinations, an empty list, more than 25 waypoints. The extension raises it as a plain error with no code; the status is the gateway's. | Correct the input. The messages are in the [API reference](api-reference.md#7-errors). |
| `404 GOOGLE_MAPS_ZERO_RESULTS` | Google answered `ZERO_RESULTS`. | Send a different address or place. A retry returns the same error. |
| `403 GOOGLE_MAPS_REQUEST_DENIED` | Google answered `REQUEST_DENIED`. The message names billing, but Google returns this status for other denials too. | Check the key, its allowed APIs and billing in the Google Cloud project. |
| `429 GOOGLE_MAPS_OVER_QUERY_LIMIT` | Google answered `OVER_QUERY_LIMIT`. | Wait for the quota to reset or raise it in Google Cloud. |
| `429 GOOGLE_MAPS_API_RATE_LIMITED` | The sender returned HTTP 429. | Retry after a pause. |
| `401 GOOGLE_MAPS_API_KEY_INVALID` | The sender returned an HTTP status that is neither 2xx nor 429. The code is the same for every such status; the message carries the number. | Read the status in the message; check the key. |
| `502 GOOGLE_MAPS_API_ERROR` | The response body was not JSON. | Retry. |
| A 200 whose body `status` is `INVALID_REQUEST`, `NOT_FOUND` or `UNKNOWN_ERROR` | The extension returns any parsed JSON body whose status is not one of the three it maps. | Check the body `status` before you use it. |

## 6. What it stores and where it sends data

The extension stores nothing: it has no table and no migration.

Where it sends data: each Google Maps request goes through the platform's authenticated send as `GET /maps/api/<service>/json?<query>` on `maps.googleapis.com`, under the role `google-maps-api`, with the header `Accept: application/json`. The query carries the cleaned inputs of the call (an address, coordinates, typed text, a place id, origins and destinations, a route) and never a key. The platform adds the key itself.

Audit events are listed in the [API reference](api-reference.md#6-events-the-extension-writes).

## 7. Limits

| Limit | Value |
|---|---|
| Address (forward geocode, origin, destination, matrix entry, waypoint) | 1 to 500 characters after trimming; control characters removed, longer values cut |
| Region | the first 2 characters of `region` |
| Latitude, longitude | -90 to 90, -180 to 180 |
| Autocomplete input | 2 to 200 characters after trimming; control characters removed, longer values cut |
| Session token | characters `a-z A-Z 0-9 _ -` only, cut at 64 |
| Place id | characters `a-z A-Z 0-9 _ -` only, cut at 256 |
| Distance matrix | 1 to 10 origins and 1 to 10 destinations |
| Travel mode | `driving`, `walking`, `transit`, `bicycling` |
| `departure_time` | cut at 32 characters; not otherwise checked |
| Waypoints | 0 to 25 |

The extension sets no rate limit, payload cap or page size of its own.

## 8. Placeholders

| Placeholder | Meaning |
|---|---|
| `<gateway-url>` | The base URL of the project's gateway. |
| `<project-slug>` | The project's slug. |
| `<project-id>` | The project's id. |
| `<operator-token>` | A token the gateway accepts for the extension's routes, read from the environment (`K9O_OPERATOR_TOKEN`). |
| `<street-address>` | An address as free text. |
| `<region-code>` | A region bias; the first two characters are sent. |
| `<latitude>`, `<longitude>` | Decimal degrees. |
| `<typed-text>` | What a user has typed, 2 to 200 characters after trimming. |
| `<session-token>` | A client-chosen autocomplete session token. |
| `<place-id>` | A Google place id. |
| `<origin-address>`, `<destination-address>`, `<stop-address>` | Addresses as free text. |
| `<service>`, `<query>` | The Google Maps service path and query string the extension builds. |
| `<path>` | A route path from section 2. |

## 9. Where to go next

- [Usage guide](usage-guide.md): geocode an address, reverse geocode, suggest places, read a place, compute a travel-time grid and a route, remove the extension.
- [API reference](api-reference.md): every route, setting, event and error.
