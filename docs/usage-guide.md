# Google Maps Geocoding usage guide

Tasks in the order you do them. For orientation, see the [README](README.md); for every field and error, see the [API reference](api-reference.md). Placeholders are listed in the README.

For: integrators and operators.

## Contents

1. [Geocode an address](#1-geocode-an-address)
2. [Reverse geocode a coordinate pair](#2-reverse-geocode-a-coordinate-pair)
3. [Suggest places while a user types](#3-suggest-places-while-a-user-types)
4. [Read one place](#4-read-one-place)
5. [Compute a travel-time grid](#5-compute-a-travel-time-grid)
6. [Compute a route](#6-compute-a-route)
7. [Check the audit events and the settings](#7-check-the-audit-events-and-the-settings)
8. [Stop it and remove it](#8-stop-it-and-remove-it)
9. [Follow the data end to end](#9-follow-the-data-end-to-end)

## 1. Geocode an address

**Goal**: Send an address to `/geocode/forward` and read the outcome.

**Before you start**: The extension is installed in the project. You hold a token the gateway accepts for its routes, set in `K9O_OPERATOR_TOKEN`. A Google API key is bound to the role `google-maps-api` for the host `maps.googleapis.com`. Every call goes to Google; nothing is cached.

1. Send the request. `address` is required. `region` is optional: the first two characters are sent to Google as a bias, and `us` applies when the body has none. The extension trims the address, removes control characters and cuts it at 500 characters, then sends the request.

`snippets/illustrative/forward-geocode.sh`

Illustrative: shows the shape of the call. Replace the placeholders for your project.

```sh
# Illustrative: shows the shape of the call. Replace the placeholders for your project.
# Geocode one address. Reads the access token from K9O_OPERATOR_TOKEN.
curl -i -X POST "<gateway-url>/@<project-slug>/extensions/google-maps-geocoding/api/google-maps-geocoding/geocode/forward" \
  -H "Authorization: Bearer $K9O_OPERATOR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
  "address": "<street-address>",
  "region": "<region-code>"
}'

# Status 200: The body is the Google Maps response object, unchanged. Check its own status field.
# Result.code === GOOGLE_MAPS_CREDENTIAL_BROKER_UNAVAILABLE: The platform's authenticated send did not complete. Check the binding of google-maps-api, then retry.
# Result.code === GOOGLE_MAPS_ZERO_RESULTS: Google Maps found no match for this address.
```

**Check**: A 200 body is the Google Maps response object, for example with `status` and `results`.

**When it goes wrong**:

- `503 GOOGLE_MAPS_CREDENTIAL_BROKER_UNAVAILABLE`: the platform's authenticated send did not complete. Check the binding of `google-maps-api`.
- An error whose message starts `google-maps-geocoding: address must not be empty.`: the address is missing, not a string, or blank after trimming.
- `404 GOOGLE_MAPS_ZERO_RESULTS`: Google found no match.

**Next**: reverse geocode (task 2).

## 2. Reverse geocode a coordinate pair

**Goal**: Turn a latitude and longitude into addresses.

**Before you start**: As in task 1.

1. Send `lat` and `lng` as JSON numbers. Latitude must be -90 to 90 and longitude -180 to 180.

`snippets/illustrative/reverse-geocode.sh`

Illustrative: shows the shape of the call. Replace the placeholders for your project.

```sh
# Illustrative: shows the shape of the call. Replace the placeholders for your project.
# Turn one coordinate pair into an address. Reads the access token from K9O_OPERATOR_TOKEN.
curl -i -X POST "<gateway-url>/@<project-slug>/extensions/google-maps-geocoding/api/google-maps-geocoding/geocode/reverse" \
  -H "Authorization: Bearer $K9O_OPERATOR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
  "lat": <latitude>,
  "lng": <longitude>
}'
```

**Check**: A 200 body is the Google Maps response object.

**When it goes wrong**:

- `400` with `{ "error": "lat and lng are required numbers." }`: a field is missing or is a string.
- An error whose message starts `google-maps-geocoding: latitude` or `longitude`: the value is out of range.
- `503 GOOGLE_MAPS_CREDENTIAL_BROKER_UNAVAILABLE`: as in task 1.

**Next**: suggest places (task 3).

## 3. Suggest places while a user types

**Goal**: Get suggestions for typed text.

**Before you start**: As in task 1.

1. Send `input` (2 to 200 characters after trimming). Send `session_token` to group the calls of one typing session; the extension removes every character outside `a-z A-Z 0-9 _ -` and cuts it at 64. It sends the token as `sessiontoken` and adds nothing else.

`snippets/illustrative/place-autocomplete.sh`

Illustrative: shows the shape of the call. Replace the placeholders for your project.

```sh
# Illustrative: shows the shape of the call. Replace the placeholders for your project.
# Ask for address suggestions for what a user has typed. Reads the access token from K9O_OPERATOR_TOKEN.
curl -i -X POST "<gateway-url>/@<project-slug>/extensions/google-maps-geocoding/api/google-maps-geocoding/places/autocomplete" \
  -H "Authorization: Bearer $K9O_OPERATOR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
  "input": "<typed-text>",
  "session_token": "<session-token>"
}'
```

**Check**: A 200 body is the Google Maps response object, with `predictions` when Google returns them.

**When it goes wrong**:

- An error whose message is `google-maps-geocoding: autocomplete input must be at least 2 characters.`: send more text.
- `503 GOOGLE_MAPS_CREDENTIAL_BROKER_UNAVAILABLE`: the platform's authenticated send did not complete.

**Next**: read one place (task 4).

## 4. Read one place

**Goal**: Read the details of a place by its id.

**Before you start**: As in task 3.

1. Send `place_id`. The extension removes every character outside `a-z A-Z 0-9 _ -` and cuts it at 256.

`snippets/illustrative/place-details.sh`

Illustrative: shows the shape of the call. Replace the placeholders for your project.

```sh
# Illustrative: shows the shape of the call. Replace the placeholders for your project.
# Read the details of one place by its place id. Reads the access token from K9O_OPERATOR_TOKEN.
curl -i -X POST "<gateway-url>/@<project-slug>/extensions/google-maps-geocoding/api/google-maps-geocoding/places/details" \
  -H "Authorization: Bearer $K9O_OPERATOR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
  "place_id": "<place-id>"
}'
```

**Check**: A 200 body is the Google Maps response object, with `result` when Google returns it.

**When it goes wrong**:

- `400` with `{ "error": "place_id is required." }`: nothing is left of `place_id` after cleaning.
- `503 GOOGLE_MAPS_CREDENTIAL_BROKER_UNAVAILABLE`: the platform's authenticated send did not complete.

**Next**: compute a travel-time grid (task 5).

## 5. Compute a travel-time grid

**Goal**: Get travel time and distance for every origin and destination pair.

**Before you start**: As in task 3.

1. Send `origins` and `destinations`, each an array of 1 to 10 address strings. `mode` is optional: `driving`, `walking`, `transit` or `bicycling`; `driving` applies when the body has none. `departure_time` is optional and passed on cut at 32 characters. The extension joins the entries with `|`.

`snippets/illustrative/distance-matrix.sh`

Illustrative: shows the shape of the call. Replace the placeholders for your project.

```sh
# Illustrative: shows the shape of the call. Replace the placeholders for your project.
# Ask for travel time and distance between origins and destinations. Reads the access token from K9O_OPERATOR_TOKEN.
curl -i -X POST "<gateway-url>/@<project-slug>/extensions/google-maps-geocoding/api/google-maps-geocoding/distance-matrix" \
  -H "Authorization: Bearer $K9O_OPERATOR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
  "origins": [
    "<origin-address>"
  ],
  "destinations": [
    "<destination-address>"
  ],
  "mode": "driving"
}'
```

**Check**: A 200 body is the Google Maps response object, with `rows` when Google returns them.

**When it goes wrong**:

- An error whose message is `google-maps-geocoding: origins must be 1–10 entries.` or `destinations must be 1–10 entries.`: send between 1 and 10 of each.
- An error whose message is `google-maps-geocoding: unknown travel mode "<mode>".`: use one of the four modes.
- `503 GOOGLE_MAPS_CREDENTIAL_BROKER_UNAVAILABLE`: the platform's authenticated send did not complete.

**Next**: compute a route (task 6).

## 6. Compute a route

**Goal**: Get a route between two addresses through optional stops.

**Before you start**: As in task 3.

1. Send `origin` and `destination`. `waypoints` is optional, an array of up to 25 address strings, joined with `|`. The route is requested in the order given; the extension asks Google for no optimisation.

`snippets/illustrative/directions.sh`

Illustrative: shows the shape of the call. Replace the placeholders for your project.

```sh
# Illustrative: shows the shape of the call. Replace the placeholders for your project.
# Ask for a route between two addresses with optional stops. Reads the access token from K9O_OPERATOR_TOKEN.
curl -i -X POST "<gateway-url>/@<project-slug>/extensions/google-maps-geocoding/api/google-maps-geocoding/directions" \
  -H "Authorization: Bearer $K9O_OPERATOR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
  "origin": "<origin-address>",
  "destination": "<destination-address>",
  "waypoints": [
    "<stop-address>"
  ]
}'
```

**Check**: A 200 body is the Google Maps response object, with `routes` when Google returns them.

**When it goes wrong**:

- An error whose message is `google-maps-geocoding: maximum 25 waypoints per Directions request.`: send 25 or fewer.
- `503 GOOGLE_MAPS_CREDENTIAL_BROKER_UNAVAILABLE`: the platform's authenticated send did not complete.

**Next**: check the audit events and settings (task 7).

## 7. Check the audit events and the settings

**Goal**: Know what is written and what is fixed.

**Before you start**: The extension is installed.

1. The only audit event is `extension.google-maps-geocoding.api.called`, with the payload `{ "op": <name> }`. It is written after a call that was sent and returned, and only when `audit_api_calls_enabled` is true. That value is `false` and no install or request changes it, so the extension writes no event.
2. `us` is the region and `driving` the matrix mode when a body names none. An `audit_api_calls_enabled` value in a request body changes nothing.

**Check**: The audit log holds no `extension.google-maps-geocoding.api.called` event.

**When it goes wrong**: An event is expected: the flag is off and nothing turns it on.

**Next**: remove the extension (task 8).

## 8. Stop it and remove it

**Goal**: Remove the extension.

**Before you start**: You are an operator of the project.

1. Uninstall the extension from the project. It has no table and holds no credential, so there is no data to delete.
2. Remove the Google API key under the role `google-maps-api` where you entered it. The extension never held it.

**Check**: The extension is gone from the project's extension list.

**When it goes wrong**: A request still reaches Google under the key: it comes from something else that holds the key.

**Next**: follow the data end to end (task 9).

## 9. Follow the data end to end

**Goal**: See what arrives and what leaves.

**Before you start**: You have read task 1.

1. A caller sends a `POST` to a route with a JSON body and a token. The gateway admits it and runs the function `bff`.
2. The extension cleans the inputs, builds `GET /maps/api/<service>/json?<query>` with the header `Accept: application/json` and hands it to the platform's authenticated send under the role `google-maps-api`. The query holds the cleaned inputs and no key.
3. The platform adds the key and sends the request to `maps.googleapis.com`. The response body is mapped as in the [API reference](api-reference.md#7-errors) and returned. Nothing is stored.
4. When the send does not complete, the route returns `503 GOOGLE_MAPS_CREDENTIAL_BROKER_UNAVAILABLE`.

**Check**: No request carries a key.

**When it goes wrong**: See the [README troubleshooting table](README.md#5-troubleshooting).
