import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { manifest } from "../manifest.ts";
import { buildHandlers, ROUTE_PATHS } from "../src/main.ts";
import { createRouteSender } from "../src/route-sender.ts";
import { GOOGLE_MAPS_API_ROLE } from "../src/outbound.ts";

const m = manifest as unknown as Record<string, any>;

describe("google-maps-geocoding credential role and grants", () => {
  test("requires is exactly one vendor role on the google-maps-geocoding issuer, bearer, maps.googleapis.com, no purpose", () => {
    expect(m.requires).toEqual([
      { role: "google-maps-api", issuer: "google-maps-geocoding", shape: "bearer", destination_hosts: ["maps.googleapis.com"] },
    ]);
    expect(m.requires[0]).not.toHaveProperty("purpose");
    expect(GOOGLE_MAPS_API_ROLE).toBe("google-maps-api");
  });

  test("the permission list is exactly one egress authenticated_send on that role: no other egress grant, no tables grant", () => {
    expect(m.permissions).toEqual([{ domain: "egress", action: "authenticated_send", qualifier: ["google-maps-api"] }]);
  });

  test("one sandbox function `bff`, entry point src/background.ts, named as the runtime_api function", () => {
    expect(m.surfaces.runtime_api).toEqual({ function: "bff" });
    expect(m.surfaces.background_logic.functions.map((f: any) => [f.name, f.tier, f.entry_point])).toEqual([["bff", "sandbox", "src/background.ts"]]);
  });
});

describe("no request carries the key", () => {
  const ORIGIN = "https://maps.googleapis.com";
  /** The target the sender posted: it must be `url` on the pinned origin, never `path`. */
  const rel = (sent: Record<string, any>): string => {
    expect(sent).not.toHaveProperty("path");
    expect(sent.url.startsWith(ORIGIN + "/")).toBe(true);
    return sent.url.slice(ORIGIN.length);
  };
  const CTX = { baseUrl: "https://gw.example.test", projectSlug: "proj", extensionSlug: "google-maps-geocoding", pluginToken: "tok-plugin-abc" };
  const BODIES: Record<string, Record<string, unknown>> = {
    "/geocode/forward": { address: "1 Main St" },
    "/geocode/reverse": { lat: 1.5, lng: 2.5 },
    "/places/autocomplete": { input: "Lag", session_token: "abc" },
    "/places/details": { place_id: "ChIJabc" },
    "/distance-matrix": { origins: ["A St"], destinations: ["B St"] },
    "/directions": { origin: "A St", destination: "B St" },
  };

  test("every route goes to the credential route for the role; the forwarded request has no key in URL, header or body", async () => {
    const calls: { url: string; init: { method: string; headers: Record<string, string>; body: string } }[] = [];
    const f = async (url: string, init: { method: string; headers: Record<string, string>; body: string }) => {
      calls.push({ url, init });
      return { ok: true, status: 200, text: async () => JSON.stringify({ data: { status: 200, headers: {}, body: JSON.stringify({ status: "OK", results: [] }) } }) };
    };
    const handlers = buildHandlers({ audit: { emit: async () => undefined } } as never, createRouteSender(CTX, ORIGIN, f));
    expect(Object.keys(BODIES)).toEqual([...ROUTE_PATHS]);
    for (const path of ROUTE_PATHS) {
      // Hostile request fields: the handlers read none of them.
      await handlers[path]!({ body: { ...BODIES[path], key: "k-secret-1", api_key: "k-secret-2", apiKey: "k-secret-3" } });
    }
    expect(calls).toHaveLength(ROUTE_PATHS.length);
    for (const c of calls) {
      expect(c.url).toBe("https://gw.example.test/@proj/extensions/google-maps-geocoding/credentials/google-maps-api/send");
      expect(c.init.headers).toEqual({ authorization: "Bearer tok-plugin-abc", "content-type": "application/json" });
      const sent = JSON.parse(c.init.body);
      expect(sent.method).toBe("GET");
      expect(rel(sent).startsWith("/maps/api/")).toBe(true);
      expect(new URLSearchParams(rel(sent).split("?")[1]).has("key")).toBe(false);
      expect(Object.keys(sent.headers ?? {}).map((h: string) => h.toLowerCase())).toEqual(["accept"]);
      expect(sent.body).toBeUndefined();
      expect(c.url + JSON.stringify(sent)).not.toMatch(/k-secret|x-goog|api[-_]?key/i);
    }
  });

  test("the source never sets a `key` parameter or a key header", () => {
    for (const f of ["outbound.ts", "main.ts", "validate.ts", "background.ts", "route-sender.ts"]) {
      const src = readFileSync(join(import.meta.dir, "..", "src", f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
      expect(src).not.toMatch(/x-goog|["'`]key["'`]\s*[,\]:]|[?&]key=|api_?key["'`]/i);
    }
  });
});
