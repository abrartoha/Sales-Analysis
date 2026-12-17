import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, createApiClient } from "./http";

/** A stand-in for the API: each call is recorded and answered by `respond`. */
function fakeServer(respond) {
  const calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url, options = {}) => {
      calls.push({ url, ...options });
      const { status = 200, body = {}, headers = {} } = (await respond(url, options, calls.length)) ?? {};
      return new Response(status === 204 ? null : JSON.stringify(body), { status, headers });
    }),
  );
  return calls;
}

const bearer = (call) => call.headers?.Authorization;

describe("the API client", () => {
  let client;
  beforeEach(() => {
    client = createApiClient({ refreshUrl: "/auth/refresh" });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("sends the access token and cookies with every request", async () => {
    const calls = fakeServer(() => ({ body: { ok: true } }));
    client.setToken("token-1");

    expect(await client.get("/api/products")).toEqual({ ok: true });
    expect(bearer(calls[0])).toBe("Bearer token-1");
    expect(calls[0].credentials).toBe("include");
  });

  it("sends JSON bodies as JSON, and only then sets a content type", async () => {
    const calls = fakeServer(() => ({ status: 201, body: { id: 1 } }));

    await client.post("/api/products", { name: "Affogato" });
    expect(calls[0].method).toBe("POST");
    expect(calls[0].body).toBe('{"name":"Affogato"}');
    expect(calls[0].headers["Content-Type"]).toBe("application/json");

    await client.del("/api/products/1");
    expect(calls[1].method).toBe("DELETE");
    expect(calls[1].headers["Content-Type"]).toBeUndefined();
  });

  it("turns an error response into an ApiError carrying what the server said", async () => {
    fakeServer(() => ({
      status: 400,
      body: {
        error: "price: must not be negative",
        code: "VALIDATION_ERROR",
        details: [{ field: "price", message: "must not be negative" }],
        requestId: "req-42",
      },
    }));

    const error = await client.post("/api/products", { price: -1 }).catch((err) => err);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.message).toBe("price: must not be negative");
    expect(error).toMatchObject({ status: 400, code: "VALIDATION_ERROR", requestId: "req-42" });
    expect(error.details[0].field).toBe("price");
  });

  it("explains a failed connection instead of surfacing a TypeError", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const error = await client.get("/api/products").catch((err) => err);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.message).toMatch(/Could not reach the server/);
  });

  it("returns null for an empty response", async () => {
    fakeServer(() => ({ status: 204 }));
    expect(await client.del("/api/thing")).toBeNull();
  });
});

describe("an expired access token", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is refreshed once and the request retried, without the caller noticing", async () => {
    const client = createApiClient({ refreshUrl: "/auth/refresh" });
    client.setToken("stale");
    const calls = fakeServer((url, options) => {
      if (url === "/auth/refresh") return { body: { accessToken: "fresh", user: { name: "Owner" } } };
      return options.headers.Authorization === "Bearer fresh" ? { body: { products: [] } } : { status: 401 };
    });

    expect(await client.get("/api/products")).toEqual({ products: [] });
    expect(calls.map((call) => call.url)).toEqual(["/api/products", "/auth/refresh", "/api/products"]);
    expect(calls[1].method).toBe("POST");
    expect(bearer(calls[2])).toBe("Bearer fresh");
  });

  it("triggers a single refresh however many requests fail at once", async () => {
    const client = createApiClient({ refreshUrl: "/auth/refresh" });
    client.setToken("stale");
    const calls = fakeServer(async (url, options) => {
      if (url === "/auth/refresh") {
        await new Promise((resolve) => setTimeout(resolve, 10));
        return { body: { accessToken: "fresh" } };
      }
      return options.headers.Authorization === "Bearer fresh" ? { body: { url } } : { status: 401 };
    });

    const results = await Promise.all(["/api/a", "/api/b", "/api/c", "/api/d"].map((url) => client.get(url)));
    expect(results.map((result) => result.url)).toEqual(["/api/a", "/api/b", "/api/c", "/api/d"]);
    expect(calls.filter((call) => call.url === "/auth/refresh")).toHaveLength(1);
  });

  it("ends the session when the refresh is refused", async () => {
    const client = createApiClient({ refreshUrl: "/auth/refresh" });
    client.setToken("stale");
    const expired = vi.fn();
    client.onSessionExpired(expired);
    const calls = fakeServer(() => ({ status: 401, body: { error: "Session expired." } }));

    const error = await client.get("/api/products").catch((err) => err);
    expect(error.status).toBe(401);
    expect(expired).toHaveBeenCalledOnce();

    // The dead token is not sent again.
    await client.get("/api/products").catch(() => {});
    expect(bearer(calls.at(-1))).toBeUndefined();
  });

  it("does not try to refresh a request that was never signed in", async () => {
    const client = createApiClient({ refreshUrl: "/auth/refresh" });
    const calls = fakeServer(() => ({ status: 401, body: { error: "Access token required." } }));

    await expect(client.get("/api/products")).rejects.toThrow("Access token required.");
    expect(calls).toHaveLength(1);
  });

  it("retries once only: a second 401 is reported, not looped on", async () => {
    const client = createApiClient({ refreshUrl: "/auth/refresh" });
    client.setToken("stale");
    const calls = fakeServer((url) =>
      url === "/auth/refresh" ? { body: { accessToken: "fresh" } } : { status: 401 },
    );

    await expect(client.get("/api/products")).rejects.toMatchObject({ status: 401 });
    expect(calls).toHaveLength(3);
  });
});

describe("separate clients", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keep separate sessions, so the staff portal never borrows the dashboard's token", async () => {
    const dashboard = createApiClient({ refreshUrl: "/auth/refresh" });
    const portal = createApiClient({ refreshUrl: "/auth/staff/refresh" });
    dashboard.setToken("admin-token");
    const calls = fakeServer(() => ({ body: {} }));

    await portal.get("/api/staff-portal/me");
    expect(bearer(calls[0])).toBeUndefined();

    dashboard.clearToken();
    await dashboard.get("/api/products");
    expect(bearer(calls[1])).toBeUndefined();
  });
});
