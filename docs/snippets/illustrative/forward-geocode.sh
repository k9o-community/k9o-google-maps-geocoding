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
