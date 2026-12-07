import { describe, expect, test } from "bun:test";
import {
  forwardGeocode,
  reverseGeocode,
  placeAutocomplete,
  placeDetails,
  distanceMatrix,
  directions,
  refusingSender,
  GOOGLE_MAPS_API_ROLE,
  type AuthenticatedSender,
  type SenderRequest,
  type SenderResponse,
} from "../src/outbound.ts";
import { GOOGLE_MAPS_ERROR_CODE } from "../src/errors.ts";

type Call = { role: string; request: SenderRequest };

function fake(
  reply: Partial<SenderResponse> | ((r: SenderRequest) => Partial<SenderResponse>) = {},
): { sender: AuthenticatedSender; calls: Call[] } {
  const calls: Call[] = [];
  const sender: AuthenticatedSender = {
    async send(role, request) {
      calls.push({ role, request });
      const r = typeof reply === "function" ? reply(request) : reply;
      return { status: 200, headers: {}, body: JSON.stringify({ status: "OK", results: [] }), ...r };
    },
  };
  return { sender, calls };
}

function parts(url: string): { path: string; q: URLSearchParams } {
  const i = url.indexOf("?");
  return { path: i < 0 ? url : url.slice(0, i), q: new URLSearchParams(i < 0 ? "" : url.slice(i + 1)) };
}

function noSecretShape(call: Call): void {
  expect(call.role).toBe(GOOGLE_MAPS_API_ROLE);
  expect(call.request.url.startsWith("/")).toBe(true);
  expect(call.request.url).not.toMatch(/^[a-z]+:\/\//i);
  const { q } = parts(call.request.url);
  expect(q.has("key")).toBe(false);
  for (const k of Object.keys(call.request.headers ?? {})) {
    expect(k.toLowerCase()).not.toMatch(/authorization|api-key|x-goog|signature/);
  }
}

describe("request shape (fake sender)", () => {
  test("role is the pinned literal", () => {
    expect(GOOGLE_MAPS_API_ROLE).toBe("google-maps-api");
  });

  test("forwardGeocode: GET geocode with address+region, no key", async () => {
    const { sender, calls } = fake();
    await forwardGeocode({ address: "  1600 Amphitheatre Pkwy ", region: "gb" }, sender);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.request.method).toBe("GET");
    expect(calls[0]!.request.body).toBeUndefined();
    const { path, q } = parts(calls[0]!.request.url);
    expect(path).toBe("/maps/api/geocode/json");
    expect(q.get("address")).toBe("1600 Amphitheatre Pkwy");
    expect(q.get("region")).toBe("gb");
    expect([...q.keys()].sort()).toEqual(["address", "region"]);
    noSecretShape(calls[0]!);
  });

  test("forwardGeocode: region defaults to us and is cut to 2 chars", async () => {
    const a = fake();
    await forwardGeocode({ address: "x" }, a.sender);
    expect(parts(a.calls[0]!.request.url).q.get("region")).toBe("us");
    const b = fake();
    await forwardGeocode({ address: "x", region: "gbr" }, b.sender);
    expect(parts(b.calls[0]!.request.url).q.get("region")).toBe("gb");
  });

  test("reverseGeocode: latlng param on geocode path", async () => {
    const { sender, calls } = fake();
    await reverseGeocode({ lat: 37.422, lng: -122.084 }, sender);
    const { path, q } = parts(calls[0]!.request.url);
    expect(path).toBe("/maps/api/geocode/json");
    expect(q.get("latlng")).toBe("37.422,-122.084");
    expect([...q.keys()]).toEqual(["latlng"]);
    noSecretShape(calls[0]!);
  });

  test("placeAutocomplete: input + sanitised sessiontoken", async () => {
    const { sender, calls } = fake();
    await placeAutocomplete({ input: "1600 Pen", sessionToken: "ab!c_d-9" }, sender);
    const { path, q } = parts(calls[0]!.request.url);
    expect(path).toBe("/maps/api/place/autocomplete/json");
    expect(q.get("input")).toBe("1600 Pen");
    expect(q.get("sessiontoken")).toBe("abc_d-9");
    noSecretShape(calls[0]!);
  });

  test("placeAutocomplete: no sessiontoken when none given", async () => {
    const { sender, calls } = fake();
    await placeAutocomplete({ input: "ab" }, sender);
    expect(parts(calls[0]!.request.url).q.has("sessiontoken")).toBe(false);
  });

  test("placeDetails: place_id sanitised", async () => {
    const { sender, calls } = fake();
    await placeDetails({ placeId: "ChIJ&key=evil" }, sender);
    const { path, q } = parts(calls[0]!.request.url);
    expect(path).toBe("/maps/api/place/details/json");
    expect(q.get("place_id")).toBe("ChIJkeyevil");
    expect(q.has("key")).toBe(false);
    noSecretShape(calls[0]!);
  });

  test("distanceMatrix: pipe-joined, mode default driving, departure_time optional", async () => {
    const { sender, calls } = fake();
    await distanceMatrix({ origins: ["A", "B"], destinations: ["C"], departureTime: "now" }, sender);
    const { path, q } = parts(calls[0]!.request.url);
    expect(path).toBe("/maps/api/distancematrix/json");
    expect(q.get("origins")).toBe("A|B");
    expect(q.get("destinations")).toBe("C");
    expect(q.get("mode")).toBe("driving");
    expect(q.get("departure_time")).toBe("now");
    noSecretShape(calls[0]!);
  });

  test("distanceMatrix: mode passes through when valid", async () => {
    const { sender, calls } = fake();
    await distanceMatrix({ origins: ["A"], destinations: ["C"], mode: "walking" }, sender);
    const q = parts(calls[0]!.request.url).q;
    expect(q.get("mode")).toBe("walking");
    expect(q.has("departure_time")).toBe(false);
  });

  test("directions: origin/destination, waypoints only when present", async () => {
    const a = fake();
    await directions({ origin: "A", destination: "B", waypoints: ["P1", "P2"] }, a.sender);
    const { path, q } = parts(a.calls[0]!.request.url);
    expect(path).toBe("/maps/api/directions/json");
    expect(q.get("origin")).toBe("A");
    expect(q.get("destination")).toBe("B");
    expect(q.get("waypoints")).toBe("P1|P2");
    noSecretShape(a.calls[0]!);

    const b = fake();
    await directions({ origin: "A", destination: "B" }, b.sender);
    expect(parts(b.calls[0]!.request.url).q.has("waypoints")).toBe(false);
  });
});

describe("response / error mapping", () => {
  const run = (r: Partial<SenderResponse>) => forwardGeocode({ address: "x" }, fake(r).sender);

  test("returns the parsed body on OK", async () => {
    const body = { status: "OK", results: [{ place_id: "p" }] };
    expect(await run({ body: JSON.stringify(body) })).toEqual(body);
  });

  test("HTTP 429 -> API_RATE_LIMITED", async () => {
    await expect(run({ status: 429 })).rejects.toMatchObject({ code: GOOGLE_MAPS_ERROR_CODE.API_RATE_LIMITED });
  });

  test("other non-2xx -> API_KEY_INVALID (unchanged mapping)", async () => {
    await expect(run({ status: 403 })).rejects.toMatchObject({
      code: GOOGLE_MAPS_ERROR_CODE.API_KEY_INVALID,
      message: "Maps API HTTP 403",
    });
    await expect(run({ status: 500 })).rejects.toMatchObject({ code: GOOGLE_MAPS_ERROR_CODE.API_KEY_INVALID });
  });

  test("body status REQUEST_DENIED / OVER_QUERY_LIMIT / ZERO_RESULTS", async () => {
    await expect(run({ body: JSON.stringify({ status: "REQUEST_DENIED" }) })).rejects.toMatchObject({
      code: GOOGLE_MAPS_ERROR_CODE.REQUEST_DENIED,
    });
    await expect(run({ body: JSON.stringify({ status: "OVER_QUERY_LIMIT" }) })).rejects.toMatchObject({
      code: GOOGLE_MAPS_ERROR_CODE.OVER_QUERY_LIMIT,
    });
    await expect(run({ body: JSON.stringify({ status: "ZERO_RESULTS" }) })).rejects.toMatchObject({
      code: GOOGLE_MAPS_ERROR_CODE.ZERO_RESULTS,
    });
  });

  test("non-JSON 200 body -> API_ERROR", async () => {
    await expect(run({ body: "<html>" })).rejects.toMatchObject({ code: GOOGLE_MAPS_ERROR_CODE.API_ERROR });
  });
});

describe("validation rejections happen before any send", () => {
  async function never(fn: (s: AuthenticatedSender) => Promise<unknown>, re: RegExp) {
    const { sender, calls } = fake();
    await expect(fn(sender)).rejects.toThrow(re);
    expect(calls).toHaveLength(0);
  }

  test("empty address", () => never((s) => forwardGeocode({ address: "  " }, s), /must not be empty/));
  test("latitude out of range", () => never((s) => reverseGeocode({ lat: 91, lng: 0 }, s), /latitude/));
  test("longitude out of range", () => never((s) => reverseGeocode({ lat: 0, lng: 181 }, s), /longitude/));
  test("autocomplete too short", () => never((s) => placeAutocomplete({ input: "a" }, s), /at least 2/));
  test("place_id empty after sanitising", () => never((s) => placeDetails({ placeId: "!!!" }, s), /place_id/));
  test("unknown travel mode", () =>
    never((s) => distanceMatrix({ origins: ["A"], destinations: ["B"], mode: "flying" }, s), /unknown travel mode/));
  test("matrix > 10 origins", () =>
    never((s) => distanceMatrix({ origins: new Array(11).fill("A"), destinations: ["B"] }, s), /origins/));
  test("> 25 waypoints", () =>
    never((s) => directions({ origin: "A", destination: "B", waypoints: new Array(26).fill("W") }, s), /maximum 25/));
});

describe("refusingSender", () => {
  test("rejects with the typed code and performs no fetch", async () => {
    const realFetch = globalThis.fetch;
    let fetched = 0;
    globalThis.fetch = (async () => {
      fetched++;
      return new Response("{}");
    }) as unknown as typeof fetch;
    try {
      await expect(refusingSender.send(GOOGLE_MAPS_API_ROLE, { method: "GET", url: "/maps/api/geocode/json" })).rejects.toMatchObject({
        code: "GOOGLE_MAPS_CREDENTIAL_BROKER_UNAVAILABLE",
      });
      await expect(forwardGeocode({ address: "x" })).rejects.toMatchObject({
        code: "GOOGLE_MAPS_CREDENTIAL_BROKER_UNAVAILABLE",
      });
      await expect(reverseGeocode({ lat: 1, lng: 1 })).rejects.toMatchObject({
        code: "GOOGLE_MAPS_CREDENTIAL_BROKER_UNAVAILABLE",
      });
      await expect(directions({ origin: "A", destination: "B" })).rejects.toMatchObject({
        code: "GOOGLE_MAPS_CREDENTIAL_BROKER_UNAVAILABLE",
      });
      expect(fetched).toBe(0);
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  test("error code value and status", () => {
    expect(GOOGLE_MAPS_ERROR_CODE.CREDENTIAL_BROKER_UNAVAILABLE).toBe("GOOGLE_MAPS_CREDENTIAL_BROKER_UNAVAILABLE");
  });
});
