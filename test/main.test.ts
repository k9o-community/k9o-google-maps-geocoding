import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { manifest } from "../manifest.ts";
import * as main from "../src/main.ts";
import { install, configure, uninstall, registerHandlers, RETIRED_MESSAGE } from "../src/main.ts";
import { GOOGLE_MAPS_ERROR_CODE } from "../src/errors.ts";
import { SPEC_DEFAULT_SETTINGS, effectiveSettings, type GoogleMapsSettings } from "../src/settings.ts";
import type { AuthenticatedSender, SenderRequest } from "../src/outbound.ts";

type Handler = (req: { body: unknown }) => Promise<{ status?: number; body: unknown }>;

function harness(reply: { status?: number; body?: string } = {}, settings?: Partial<GoogleMapsSettings>) {
  const handlers = new Map<string, Handler>();
  const audits: { name: string; payload: unknown }[] = [];
  const sent: SenderRequest[] = [];
  const k9o = {
    bff: { handle: (p: string, h: Handler) => void handlers.set(p, h) },
    audit: { emit: async (name: string, payload: unknown) => void audits.push({ name, payload }) },
  };
  const sender: AuthenticatedSender = {
    async send(_role, request) {
      sent.push(request);
      return { status: reply.status ?? 200, headers: {}, body: reply.body ?? JSON.stringify({ status: "OK", results: [1] }) };
    },
  };
  registerHandlers(k9o as never, sender, { ...effectiveSettings(), ...settings });
  const call = (path: string, body: unknown) => handlers.get(path)!({ body });
  return { handlers, call, sent, audits };
}

describe("google-maps-geocoding manifest", () => {
  test("slug", () => {
    expect(manifest.slug).toBe("google-maps-geocoding");
  });

  test("declares no hooks and no webhookIngress", () => {
    expect((manifest as Record<string, unknown>)["hooks"]).toBeUndefined();
    expect((manifest as Record<string, unknown>)["webhookIngress"]).toBeUndefined();
  });

  test("declares the google-maps credential role (see test/credential-route.test.ts for the exact pins)", () => {
    expect((manifest as Record<string, unknown>)["requires"]).toHaveLength(1);
  });
});

describe("retired entry points", () => {
  test("install and configure refuse with the typed code whatever they are given", async () => {
    for (const fn of [install, configure]) {
      for (const args of [[], [{ api_key: "AIzaSyFAKE" }], [{}, {}]]) {
        let err: unknown;
        try {
          await fn(...args);
        } catch (e) {
          err = e;
        }
        expect((err as { code?: string }).code).toBe(GOOGLE_MAPS_ERROR_CODE.CREDENTIAL_BROKER_UNAVAILABLE);
        expect((err as Error).message).toBe(RETIRED_MESSAGE);
        expect((err as Error).message).not.toContain("AIzaSyFAKE");
      }
    }
  });

  test("uninstall is a harmless no-op", () => {
    expect(uninstall()).toBeUndefined();
  });

  test("main.ts re-exports the seam and the operations", () => {
    for (const k of [
      "forwardGeocode",
      "reverseGeocode",
      "placeAutocomplete",
      "placeDetails",
      "distanceMatrix",
      "directions",
      "refusingSender",
      "GOOGLE_MAPS_API_ROLE",
    ]) {
      expect((main as Record<string, unknown>)[k]).toBeDefined();
    }
  });

  test("no /hooks/* BFF handler is registered", () => {
    const h = harness();
    expect([...h.handlers.keys()].filter((p) => p.startsWith("/hooks"))).toEqual([]);
  });
});

describe("BFF handlers (fake client + fake sender)", () => {
  test("forward geocode: every call is sent to the vendor, nothing is stored", async () => {
    const h = harness();
    const first = await h.call("/geocode/forward", { address: "1 Main St" });
    expect(first.status).toBe(200);
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]!.url).toContain("address=1+Main+St");
    const second = await h.call("/geocode/forward", { address: "1 Main St" });
    expect(second.body).toEqual(first.body);
    expect(h.sent).toHaveLength(2);
  });

  test("audit event only when audit_api_calls_enabled", async () => {
    const h = harness();
    await h.call("/directions", { origin: "A", destination: "B" });
    expect(h.audits).toHaveLength(0);
    const on = harness({}, { auditApiCallsEnabled: true });
    await on.call("/directions", { origin: "A", destination: "B" });
    expect(on.audits).toHaveLength(1);
    h.audits.push(...on.audits);
    expect(h.audits).toEqual([
      { name: "extension.google-maps-geocoding.api.called", payload: { op: "directions" } },
    ]);
  });

  test("reverse geocode: 400 when lat/lng missing", async () => {
    const h = harness();
    const r = await h.call("/geocode/reverse", { lat: 1 });
    expect(r.status).toBe(400);
    expect(h.sent).toHaveLength(0);
  });

  test("reverse geocode: request", async () => {
    const h = harness();
    await h.call("/geocode/reverse", { lat: 1.5, lng: 2.5 });
    expect(h.sent[0]!.url).toContain("latlng=1.5%2C2.5");
  });

  test("place details: 400 when place_id empty", async () => {
    const h = harness();
    const r = await h.call("/places/details", { place_id: "" });
    expect(r.status).toBe(400);
    expect(h.sent).toHaveLength(0);
  });

  test("no handler request carries a key parameter", async () => {
    const h = harness();
    await h.call("/geocode/forward", { address: "A", api_key: "AIzaSyFAKE", key: "AIzaSyFAKE" });
    await h.call("/places/autocomplete", { input: "ab", key: "AIzaSyFAKE" });
    await h.call("/distance-matrix", { origins: ["A"], destinations: ["B"], key: "AIzaSyFAKE" });
    for (const r of h.sent) {
      expect(r.url).not.toContain("key=");
      expect(r.url).not.toContain("AIza");
    }
  });

  test("upstream errors propagate typed", async () => {
    const h = harness({ status: 429 });
    await expect(h.call("/geocode/forward", { address: "A" })).rejects.toMatchObject({
      code: GOOGLE_MAPS_ERROR_CODE.API_RATE_LIMITED,
    });
  });
});

describe("no vendor-credential custody in src", () => {
  const srcDir = join(import.meta.dir, "..", "src");
  const files = readdirSync(srcDir).filter((f) => f.endsWith(".ts"));

  test("src has files to check", () => {
    expect(files).toContain("outbound.ts");
    expect(files).not.toContain("auth.ts");
  });

  test("no src file mentions kibo, client_secret, refresh_token, Authorization or process.env", () => {
    const offenders: string[] = [];
    for (const f of files) {
      const text = readFileSync(join(srcDir, f), "utf8");
      const needles = f === "route-sender.ts" ? [/kibo/i, /client_secret/i, /refresh_token/i, /process\.env/] : [/kibo/i, /client_secret/i, /refresh_token/i, /authorization/i, /process\.env/];
      for (const needle of needles) {
        if (needle.test(text)) offenders.push(`${f}: ${needle}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  test("only background.ts (the origin) and route-sender.ts (its check) name a host or scheme, and none builds a key query parameter", () => {
    const offenders: string[] = [];
    for (const f of files) {
      const text = readFileSync(join(srcDir, f), "utf8").replace(/"http:\/\/127\.0\.0\.1:0"/g, "");
      if (f !== "background.ts" && f !== "route-sender.ts" && /https?:\/\//.test(text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, ""))) offenders.push(`${f}: url`);
      if (/set\(\s*["']key["']/.test(text)) offenders.push(`${f}: key param`);
    }
    expect(offenders).toEqual([]);
  });

  test("outbound.ts does not import the extension client or call fetch", () => {
    const text = readFileSync(join(srcDir, "outbound.ts"), "utf8");
    expect(text).not.toContain("@k9o/extension-runtime");
    expect(/\bfetch\s*\(/.test(text)).toBe(false);
  });
});

describe("no module-load client, and per-request wiring", () => {
  test("main.ts never builds a client at import (it needs no K9O_PLUGIN_TOKEN)", () => {
    const src = readFileSync(join(import.meta.dir, "..", "src", "main.ts"), "utf8");
    expect(src).not.toMatch(/createExtensionClient\s*\(/);
  });

  test("registerRoutes registers every route and builds a client from each request's dispatch context", async () => {
    const registered = new Map<string, (req: { body?: unknown }, ctx: { client: { tag: string } }) => Promise<unknown>>();
    const bff = { handle: (p: string, h: never) => void registered.set(p, h) };
    const built: string[] = [];
    main.registerRoutes(bff as never, (ctx) => {
      built.push((ctx as unknown as { client: { tag: string } }).client.tag);
      return { audit: { emit: async () => {} }, workflow: { trigger: async () => {} } } as never;
    });
    expect([...registered.keys()]).toEqual([...main.ROUTE_PATHS]);
    for (const tag of ["frame-1", "frame-2"]) {
      for (const h of registered.values()) await h({ body: {} }, { client: { tag } }).catch(() => undefined);
    }
    expect(built).toContain("frame-1");
    expect(built).toContain("frame-2");
  });

  test("the manifest names the host function and grants no tables permission", () => {
    const m = manifest as unknown as Record<string, any>;
    expect(m.surfaces.runtime_api.function).toBe("bff");
    expect(m.surfaces.background_logic.functions.map((f: { name: string; tier: string }) => [f.name, f.tier])).toEqual([["bff", "sandbox"]]);
    expect(m.permissions.some((p: { domain: string }) => p.domain === "tables")).toBe(false);
  });
});

describe("settings come from the install, never the request body", () => {
  // Documented feature-flag defaults.
  test("the effective default equals the spec default", () => {
    expect(effectiveSettings()).toEqual({
      auditApiCallsEnabled: false, // audit_api_calls_enabled
      defaultRegion: "us", // default_region
      distanceMatrixMode: "driving", // distance_matrix_mode
    });
    expect(SPEC_DEFAULT_SETTINGS).toEqual(effectiveSettings());
  });

  test("geocode_cache_enabled in the body changes nothing: there is no cache, every call is sent", async () => {
    const h = harness();
    await h.call("/geocode/forward", { address: "A", geocode_cache_enabled: true });
    await h.call("/geocode/forward", { address: "A", geocode_cache_enabled: true });
    expect(h.sent).toHaveLength(2);
  });

  test("audit_api_calls_enabled: true in the body emits no audit event, on every route", async () => {
    const h = harness();
    const flag = { audit_api_calls_enabled: true };
    await h.call("/geocode/forward", { address: "A", ...flag });
    await h.call("/geocode/reverse", { lat: 1, lng: 2, ...flag });
    await h.call("/places/autocomplete", { input: "Main St", ...flag });
    await h.call("/places/details", { place_id: "abc", ...flag });
    await h.call("/distance-matrix", { origins: ["A"], destinations: ["B"], ...flag });
    await h.call("/directions", { origin: "A", destination: "B", ...flag });
    expect(h.audits).toHaveLength(0);
  });

  test("the handlers read no setting key from the body", () => {
    const src = readFileSync(join(import.meta.dir, "..", "src", "main.ts"), "utf8");
    expect(src).not.toMatch(/_enabled|_ttl_hours/);
  });
});
