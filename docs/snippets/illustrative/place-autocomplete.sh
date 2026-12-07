# Illustrative: shows the shape of the call. Replace the placeholders for your project.
# Ask for address suggestions for what a user has typed. Reads the access token from K9O_OPERATOR_TOKEN.
curl -i -X POST "<gateway-url>/@<project-slug>/extensions/google-maps-geocoding/api/google-maps-geocoding/places/autocomplete" \
  -H "Authorization: Bearer $K9O_OPERATOR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
  "input": "<typed-text>",
  "session_token": "<session-token>"
}'
