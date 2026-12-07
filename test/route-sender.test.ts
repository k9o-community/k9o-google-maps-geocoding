import { describe, expect, test } from "bun:test";
import { createRouteSender } from "../src/route-sender.ts";
import { forwardGeocode, GOOGLE_MAPS_API_ROLE } from "../src/outbound.ts";

const ORIGIN = "https://maps.googleapis.com";
const CTX = { baseUrl: "https://gw.example.test", projectSlug: "proj", extensionSlug: "google-maps-geocoding", pluginToken: "tok-plugin-abc" };
type Init = { method: string; headers: Record<string, string>; body: string };
function fakeFetch(reply: { ok?: boolean; status?: number; body: unknown }) {
  const calls: { url: string; init: Init }[] = [];
  const f = async (url: string, init: Init) => {
    calls.push({ url, init });
    return { ok: reply.ok ?? true, status: reply.status ?? 200, text: async () => (typeof reply.body === "string" ? reply.body : JSON.stringify(reply.body)) };
  };
  return { f, calls };
}

describe("createRouteSender", () => {
  test("posts the absolute url on the pinned origin and its non-secret query to the credential route with the plugin token, and decodes a base64 reply", async () => {
    const { f, calls } = fakeFetch({ body: { data: { status: 200, headers: {}, body: Buffer.from('{"status":"OK","results":[]}').toString("base64"), bodyEncoding: "base64" } } });
    expect(await forwardGeocode({ address: "Lagos" }, createRouteSender(CTX, ORIGIN, f))).toEqual({ status: "OK", results: [] });
    expect(calls[0]!.url).toBe(`https://gw.example.test/@proj/extensions/google-maps-geocoding/credentials/${GOOGLE_MAPS_API_ROLE}/send`);
    expect(calls[0]!.init.headers.authorization).toBe("Bearer tok-plugin-abc");
    const sent = JSON.parse(calls[0]!.init.body);
    expect(sent.method).toBe("GET");
    expect(sent.url).toBe(ORIGIN + "/maps/api/geocode/json?address=Lagos&region=us");
  });

  test.each(["https://evil.test/maps/api/x", "//evil.test/x", "maps/api/x", "/a/../b", "/a\\b", ""])("refuses target %j before any call", async (target) => {
    const { f, calls } = fakeFetch({ body: {} });
    await expect(createRouteSender(CTX, ORIGIN, f).send(GOOGLE_MAPS_API_ROLE, { method: "GET", url: target })).rejects.toMatchObject({ code: "GOOGLE_MAPS_CREDENTIAL_BROKER_UNAVAILABLE" });
    expect(calls).toHaveLength(0);
  });

  test("a platform refusal carries its status and code only, not its message", async () => {
    const { f } = fakeFetch({ ok: false, status: 403, body: { error: { code: "K9O_DESTINATION_REFUSED", message: "leaks tok-plugin-abc" } } });
    const err = await createRouteSender(CTX, ORIGIN, f).send(GOOGLE_MAPS_API_ROLE, { method: "GET", url: "/maps/api/geocode/json?address=x" }).catch((e) => e);
    expect(err.code).toBe("GOOGLE_MAPS_CREDENTIAL_BROKER_UNAVAILABLE");
    expect(err.details).toEqual({ platformStatus: 403, platformCode: "K9O_DESTINATION_REFUSED" });
    expect(JSON.stringify(err.details) + err.message).not.toContain("tok-plugin-abc");
  });

  test("refuses an origin with a port, a path or a non-https scheme", () => {
    for (const o of [ORIGIN + ":8443", ORIGIN + "/v1", ORIGIN.replace("https", "http"), "evil.test"]) {
      expect(() => createRouteSender(CTX, o)).toThrow();
    }
  });
});
