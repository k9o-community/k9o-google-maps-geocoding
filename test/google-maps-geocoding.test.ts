import { describe, expect, test } from "bun:test";
import {
  sanitiseAddress,
  validateCoords,
  validateTravelMode,
  sanitisePlaceInput,
  validateMatrix,
  validateWaypoints,
} from "../src/validate.ts";
import { GoogleMapsExtensionError, GOOGLE_MAPS_ERROR_CODE } from "../src/errors.ts";

describe("sanitiseAddress", () => {
  test("trims whitespace", () => {
    expect(sanitiseAddress("  Mountain View, CA  ")).toBe("Mountain View, CA");
  });

  test("strips control characters", () => {
    const withCtrl = "123 Main St\x00\x1F";
    expect(sanitiseAddress(withCtrl)).toBe("123 Main St");
  });

  test("caps at 500 chars", () => {
    expect(sanitiseAddress("a".repeat(600)).length).toBe(500);
  });

  test("throws on empty address", () => {
    expect(() => sanitiseAddress("")).toThrow(/must not be empty/);
    expect(() => sanitiseAddress("   ")).toThrow(/must not be empty/);
  });
});

describe("validateCoords", () => {
  test("accepts valid lat/lng", () => {
    expect(() => validateCoords(37.422, -122.084)).not.toThrow();
  });

  test("rejects lat out of range", () => {
    expect(() => validateCoords(91, 0)).toThrow(/latitude/);
    expect(() => validateCoords(-91, 0)).toThrow(/latitude/);
  });

  test("rejects lng out of range", () => {
    expect(() => validateCoords(0, 181)).toThrow(/longitude/);
    expect(() => validateCoords(0, -181)).toThrow(/longitude/);
  });
});

describe("validateTravelMode", () => {
  test("accepts known modes", () => {
    expect(validateTravelMode("driving")).toBe("driving");
    expect(validateTravelMode("walking")).toBe("walking");
    expect(validateTravelMode("transit")).toBe("transit");
    expect(validateTravelMode("bicycling")).toBe("bicycling");
  });

  test("rejects unknown mode", () => {
    expect(() => validateTravelMode("flying")).toThrow(/unknown travel mode/);
  });
});

describe("sanitisePlaceInput", () => {
  test("trims whitespace", () => {
    expect(sanitisePlaceInput("  1600 Penn  ").startsWith("1600")).toBe(true);
  });

  test("throws for input shorter than 2 chars", () => {
    expect(() => sanitisePlaceInput("A")).toThrow(/at least 2 characters/);
    expect(() => sanitisePlaceInput("")).toThrow(/at least 2 characters/);
  });

  test("caps at 200 chars", () => {
    expect(sanitisePlaceInput("a".repeat(250)).length).toBe(200);
  });
});

describe("validateMatrix", () => {
  test("accepts 1-10 origins and destinations", () => {
    const one = ["A"];
    const ten = Array.from({ length: 10 }, (_, i) => `addr_${i}`);
    expect(() => validateMatrix(one, one)).not.toThrow();
    expect(() => validateMatrix(ten, ten)).not.toThrow();
  });

  test("rejects empty origins", () => {
    expect(() => validateMatrix([], ["A"])).toThrow(/origins/);
  });

  test("rejects > 10 destinations", () => {
    const eleven = new Array(11).fill("X");
    expect(() => validateMatrix(["A"], eleven)).toThrow(/destinations/);
  });
});

describe("validateWaypoints", () => {
  test("accepts up to 25 waypoints", () => {
    expect(() => validateWaypoints(new Array(25).fill("X"))).not.toThrow();
  });

  test("rejects more than 25 waypoints", () => {
    expect(() => validateWaypoints(new Array(26).fill("X"))).toThrow(/maximum 25/);
  });
});

describe("GoogleMapsExtensionError", () => {
  test("ZERO_RESULTS maps to 404", () => {
    const err = new GoogleMapsExtensionError(GOOGLE_MAPS_ERROR_CODE.ZERO_RESULTS, "no results");
    expect(err.httpStatus).toBe(404);
    expect(err.code).toBe("GOOGLE_MAPS_ZERO_RESULTS");
  });

  test("REQUEST_DENIED maps to 403", () => {
    const err = new GoogleMapsExtensionError(GOOGLE_MAPS_ERROR_CODE.REQUEST_DENIED, "billing");
    expect(err.httpStatus).toBe(403);
  });

  test("OVER_QUERY_LIMIT maps to 429", () => {
    const err = new GoogleMapsExtensionError(GOOGLE_MAPS_ERROR_CODE.OVER_QUERY_LIMIT, "quota");
    expect(err.httpStatus).toBe(429);
  });
});
