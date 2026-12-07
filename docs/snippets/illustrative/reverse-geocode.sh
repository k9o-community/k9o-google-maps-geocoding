# Illustrative: shows the shape of the call. Replace the placeholders for your project.
# Turn one coordinate pair into an address. Reads the access token from K9O_OPERATOR_TOKEN.
curl -i -X POST "<gateway-url>/@<project-slug>/extensions/google-maps-geocoding/api/google-maps-geocoding/geocode/reverse" \
  -H "Authorization: Bearer $K9O_OPERATOR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
  "lat": <latitude>,
  "lng": <longitude>
}'
