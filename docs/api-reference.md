# Google Maps Geocoding API reference

Every function, route, setting, event and error of Google Maps Geocoding. For orientation, see the [README](README.md).

URL of every route: `<gateway-url>/@<project-slug>/extensions/google-maps-geocoding/api/google-maps-geocoding<path>`. Every route is a `POST` that takes a JSON body and `Authorization: Bearer <operator-token>`.

## Contents

1. [Functions](#1-functions)
2. [Routes and webhooks](#2-routes-and-webhooks)
3. [Tables](#3-tables)
4. [Schedules](#4-schedules)
5. [Settings](#5-settings)
6. [Events the extension writes](#6-events-the-extension-writes)
7. [Errors](#7-errors)

## 1. Functions

The extension runs one sandbox function, `bff` (runtime `bun`, tier `sandbox`, entry point `src/background.ts`). It serves every route below. It has no schedule, no event subscription and no webhook ingress.

Every route that sends to Google builds `GET /maps/api/<service>/json?<query>` and hands it to the platform's authenticated send under the role `google-maps-api`, with the header `Accept: application/json`. The manifest declares the role in `requires` (issuer `google-maps-geocoding`, shape `bearer`, host `maps.googleapis.com`). The key is never part of the query.

A response from Google is mapped in this order:

1. HTTP status 429: `GOOGLE_MAPS_API_RATE_LIMITED`.
2. Any other status outside 200 to 299: `GOOGLE_MAPS_API_KEY_INVALID`, message `Maps API HTTP <status>`.
3. A body that is not JSON: `GOOGLE_MAPS_API_ERROR`.
4. Body `status` of `REQUEST_DENIED`, `OVER_QUERY_LIMIT` or `ZERO_RESULTS`: the matching code in section 7.
5. Anything else: the parsed body is returned with 200, unchanged.

When the platform's authenticated send does not complete, the route returns `503 GOOGLE_MAPS_CREDENTIAL_BROKER_UNAVAILABLE`.

The package also exports `install`, `configure` and `uninstall`. `install` and `configure` always raise `GOOGLE_MAPS_CREDENTIAL_BROKER_UNAVAILABLE` whatever they are given, and `uninstall` does nothing. No route calls them.

## 2. Routes and webhooks

The extension has no webhook. Its six routes are below.

### `POST /geocode/forward`

Resolves an address to coordinates and address components.

| | |
|---|---|
| Called by | any caller the gateway admits to the runtime API |
| Needs | a token the gateway accepts for the project of the URL; the extension names no role |
| Idempotent | yes: it writes nothing |
| Limits | address 500 characters; no rate limit in the extension |

**Input**

| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `address` | string | yes | | Trimmed, control characters (`U+0000` to `U+001F`, `U+007F`) removed, cut at 500 characters. Empty after cleaning is an error. A value that is not a string counts as empty. |
| `region` | string | no | `us` | The first 2 characters, case kept. Sent as `region`. |

The extension sends `GET /maps/api/geocode/json?address=<address>&region=<region>` and returns the body.

**Output**

The Google Maps response body, unchanged (for example `status` and `results`). The extension adds, removes and renames no field.

**Errors**

| Code | Status | When | What to do |
|---|---|---|---|
| `GOOGLE_MAPS_CREDENTIAL_BROKER_UNAVAILABLE` | 503 | The platform's authenticated send did not complete. | Check the binding of `google-maps-api`, then retry. |
| `GOOGLE_MAPS_ZERO_RESULTS` | 404 | Google answered `ZERO_RESULTS`. | Send a different address. |
| `GOOGLE_MAPS_REQUEST_DENIED` | 403 | Google answered `REQUEST_DENIED`. | Check the key, its APIs and billing. |
| `GOOGLE_MAPS_OVER_QUERY_LIMIT` | 429 | Google answered `OVER_QUERY_LIMIT`. | Wait or raise the quota. |
| `GOOGLE_MAPS_API_RATE_LIMITED` | 429 | Google returned HTTP 429. | Retry after a pause. |
| `GOOGLE_MAPS_API_KEY_INVALID` | 401 | Google returned another non-2xx status. | Read the status in the message. |
| `GOOGLE_MAPS_API_ERROR` | 502 | The response body was not JSON. | Retry. |
| none (message `google-maps-geocoding: address must not be empty.`) | the gateway's | The address is empty after cleaning. | Send an address. |

**Example**: `snippets/illustrative/forward-geocode.sh`

### `POST /geocode/reverse`

Resolves a coordinate pair to addresses.

| | |
|---|---|
| Called by | any caller the gateway admits to the runtime API |
| Needs | a token the gateway accepts for the project of the URL; the extension names no role |
| Idempotent | yes: it writes nothing |
| Limits | latitude -90 to 90, longitude -180 to 180 |

**Input**

| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `lat` | number | yes | | -90 to 90. A string counts as missing. |
| `lng` | number | yes | | -180 to 180. A string counts as missing. |

The extension sends `GET /maps/api/geocode/json?latlng=<lat>,<lng>` and returns the body.

**Output**

The Google Maps response body, unchanged.

**Errors**

| Code | Status | When | What to do |
|---|---|---|---|
| none (body `{ "error": "lat and lng are required numbers." }`) | 400 | `lat` or `lng` is missing or not a number. | Send both as numbers. |
| none (message `google-maps-geocoding: latitude <n> out of range [-90, 90].` or `longitude <n> out of range [-180, 180].`) | the gateway's | A value is out of range. | Correct the value. |
| the codes in section 7 | as in section 7 | As for `/geocode/forward`. | As there. |

**Example**: `snippets/illustrative/reverse-geocode.sh`

### `POST /places/autocomplete`

Returns place suggestions for typed text.

| | |
|---|---|
| Called by | any caller the gateway admits to the runtime API |
| Needs | a token the gateway accepts for the project of the URL; the extension names no role |
| Idempotent | yes: it writes nothing |
| Limits | input 200 characters; session token 64 characters |

**Input**

| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `input` | string | yes | | Trimmed, control characters removed, cut at 200. Fewer than 2 characters is an error. |
| `session_token` | string | no | none | Characters outside `a-z A-Z 0-9 _ -` removed, cut at 64, sent as `sessiontoken`. Left out when nothing remains. |

Request: `GET /maps/api/place/autocomplete/json?input=<input>[&sessiontoken=<token>]`.

**Output**

The Google Maps response body, unchanged.

**Errors**

| Code | Status | When | What to do |
|---|---|---|---|
| none (message `google-maps-geocoding: autocomplete input must be at least 2 characters.`) | the gateway's | `input` is under 2 characters after cleaning. | Send more text. |
| the codes in section 7 | as in section 7 | As for `/geocode/forward`. | As there. |

**Example**: `snippets/illustrative/place-autocomplete.sh`

### `POST /places/details`

Returns the details of one place.

| | |
|---|---|
| Called by | any caller the gateway admits to the runtime API |
| Needs | a token the gateway accepts for the project of the URL; the extension names no role |
| Idempotent | yes: it writes nothing |
| Limits | place id 256 characters |

**Input**

| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `place_id` | string | yes | | Characters outside `a-z A-Z 0-9 _ -` removed, cut at 256. |

Request: `GET /maps/api/place/details/json?place_id=<place_id>`.

**Output**

The Google Maps response body, unchanged.

**Errors**

| Code | Status | When | What to do |
|---|---|---|---|
| none (body `{ "error": "place_id is required." }`) | 400 | Nothing is left of `place_id` after cleaning. | Send a place id. |
| the codes in section 7 | as in section 7 | As for `/geocode/forward`. | As there. |

**Example**: `snippets/illustrative/place-details.sh`

### `POST /distance-matrix`

Returns travel time and distance for each origin and destination pair.

| | |
|---|---|
| Called by | any caller the gateway admits to the runtime API |
| Needs | a token the gateway accepts for the project of the URL; the extension names no role |
| Idempotent | yes: it writes nothing |
| Limits | 1 to 10 origins, 1 to 10 destinations, 500 characters each |

**Input**

| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `origins` | array of string | yes | | 1 to 10 entries, each cleaned as an address. A body value that is not an array counts as empty. |
| `destinations` | array of string | yes | | 1 to 10 entries, each cleaned as an address. |
| `mode` | string | no | `driving` | One of `driving`, `walking`, `transit`, `bicycling`. |
| `departure_time` | string | no | none | Cut at 32 characters and passed on; not checked. A value that is not a string is ignored. |

Request: `GET /maps/api/distancematrix/json?origins=<a|b>&destinations=<a|b>&mode=<mode>[&departure_time=<value>]`.

**Output**

The Google Maps response body, unchanged.

**Errors**

| Code | Status | When | What to do |
|---|---|---|---|
| none (message `google-maps-geocoding: unknown travel mode "<mode>".`) | the gateway's | `mode` is not one of the four. | Use one of them. |
| none (message `google-maps-geocoding: address must not be empty.`) | the gateway's | An entry is empty after cleaning. | Remove it. |
| none (message `google-maps-geocoding: origins must be 1–10 entries.` or `destinations must be 1–10 entries.`) | the gateway's | A list is empty or has more than 10 entries. | Send 1 to 10. |
| the codes in section 7 | as in section 7 | As for `/geocode/forward`. | As there. |

**Example**: `snippets/illustrative/distance-matrix.sh`

### `POST /directions`

Returns a route between two addresses through optional waypoints.

| | |
|---|---|
| Called by | any caller the gateway admits to the runtime API |
| Needs | a token the gateway accepts for the project of the URL; the extension names no role |
| Idempotent | yes: it writes nothing |
| Limits | 25 waypoints, 500 characters per address |

**Input**

| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `origin` | string | yes | | Cleaned as an address. |
| `destination` | string | yes | | Cleaned as an address. |
| `waypoints` | array of string | no | empty | 0 to 25 entries, each cleaned as an address, joined with `\|`. Sent only when the list is not empty. |

Request: `GET /maps/api/directions/json?origin=<origin>&destination=<destination>[&waypoints=<a|b>]`. The route has no travel-mode field; the extension sends none.

**Output**

The Google Maps response body, unchanged.

**Errors**

| Code | Status | When | What to do |
|---|---|---|---|
| none (message `google-maps-geocoding: maximum 25 waypoints per Directions request.`) | the gateway's | More than 25 waypoints. | Send 25 or fewer. |
| none (message `google-maps-geocoding: address must not be empty.`) | the gateway's | The origin, destination or a waypoint is empty after cleaning. | Send an address. |
| the codes in section 7 | as in section 7 | As for `/geocode/forward`. | As there. |

**Example**: `snippets/illustrative/directions.sh`

## 3. Tables

None. The extension has no table and no migration.

## 4. Schedules

None.

## 5. Settings

The manifest declares one feature flag, `audit_api_calls_enabled`, scope `project`. `settings.ts` holds that value and two others. The extension reads no install setting, so the defaults below apply.

| Name | Type | Default | Range | Takes effect | Who changes it |
|---|---|---|---|---|---|
| `audit_api_calls_enabled` | boolean | `false` | `true`, `false` | The default is in force; no value is read. | nobody |
| `default_region` | string | `us` | 2 characters | Applies to a forward geocode whose body has no `region`. Not a manifest flag. | nobody |
| `distance_matrix_mode` | string | `driving` | `driving`, `walking`, `transit`, `bicycling` | Applies to a distance matrix whose body has no `mode`. Not a manifest flag. | nobody |

`region` and `mode` in a request body are inputs to that call and do take effect for it. An `audit_api_calls_enabled` in a request body is ignored.

## 6. Events the extension writes

| Event | When | Payload |
|---|---|---|
| `extension.google-maps-geocoding.api.called` | `audit_api_calls_enabled` is `false`, so the event is not written. When true it would be written once per call that was sent and returned. | `{ "op": string }` with `op` one of `forward_geocode`, `reverse_geocode`, `place_autocomplete`, `place_details`, `distance_matrix`, `directions` |

## 7. Errors

The extension raises the codes below with the status shown. The platform raises its own errors (for example `K9O_UNAUTHORIZED`, `K9O_FORBIDDEN`, `K9O_BFF_INTERNAL_ERROR`); the extension does not redeclare them.

| Code | Status | Where | Retry can succeed |
|---|---|---|---|
| `GOOGLE_MAPS_API_KEY_INVALID` | 401 | Any route: Google returned a status outside 200 to 299 other than 429. Message `Maps API HTTP <status>`. | after the key or the request is fixed |
| `GOOGLE_MAPS_REQUEST_DENIED` | 403 | Any route: body `status` is `REQUEST_DENIED`. Message `Maps API key lacks billing enabled.` | after the key, its APIs or billing is fixed |
| `GOOGLE_MAPS_ZERO_RESULTS` | 404 | Any route: body `status` is `ZERO_RESULTS`. | no |
| `GOOGLE_MAPS_API_RATE_LIMITED` | 429 | Any route: Google returned HTTP 429. | yes |
| `GOOGLE_MAPS_OVER_QUERY_LIMIT` | 429 | Any route: body `status` is `OVER_QUERY_LIMIT`. | after the quota resets |
| `GOOGLE_MAPS_API_ERROR` | 502 | Any route: a non-JSON response body. | yes |
| `GOOGLE_MAPS_CREDENTIAL_BROKER_UNAVAILABLE` | 503 | Any route: the platform's authenticated send did not complete. | after the binding is corrected |

An error carries no `reason` field. Two further refusals carry no code: the validation messages that start `google-maps-geocoding:` (the status is the gateway's) and the two `400` bodies of `/geocode/reverse` and `/places/details`, which are `{ "error": "<message>" }`.

The error body shape on the wire is the gateway's; the snippets read `code` and `message` from it.
