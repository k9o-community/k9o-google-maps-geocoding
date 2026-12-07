# Illustrative: shows the shape of the call. Replace the placeholders for your project.
# Read the details of one place by its place id. Reads the access token from K9O_OPERATOR_TOKEN.
curl -i -X POST "<gateway-url>/@<project-slug>/extensions/google-maps-geocoding/api/google-maps-geocoding/places/details" \
  -H "Authorization: Bearer $K9O_OPERATOR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
  "place_id": "<place-id>"
}'
