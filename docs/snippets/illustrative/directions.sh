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
