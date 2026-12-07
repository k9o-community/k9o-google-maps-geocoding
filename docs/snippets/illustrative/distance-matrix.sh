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
