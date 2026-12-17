import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import {
  TEST_ORIGIN,
  closeDatabase,
  request,
  resetData,
  seedCatalogue,
  setupDatabase,
  signedIn,
} from "../helpers/app.js";

before(setupDatabase);
beforeEach(resetData);
after(closeDatabase);

const newProduct = { name: "Affogato", category: "Coffee", price: 7.5, cost: 2.1 };

describe("roles", () => {
  it("lets a viewer read everything and change nothing", async () => {
    const catalogue = await seedCatalogue();
    const viewer = await signedIn({ email: "viewer@example.com", role: "viewer" });

    assert.equal((await viewer.get("/api/products")).status, 200);
    assert.equal((await viewer.get("/api/sales/summary?period=today")).status, 200);

    const attempts = [
      viewer.post("/api/products").send(newProduct),
      viewer.put(`/api/products/${catalogue.flatWhite}`).send({ ...newProduct, price: 0.01 }),
      viewer.del(`/api/products/${catalogue.flatWhite}`),
      viewer.post("/api/orders").send({}),
      viewer.put("/api/compliance/surcharges").send({ enabled: false }),
    ];
    for (const response of await Promise.all(attempts)) {
      assert.equal(response.status, 403);
      assert.equal(response.body.code, "FORBIDDEN");
    }

    const products = await viewer.get("/api/products");
    assert.equal(products.body.products.find((product) => product.id === catalogue.flatWhite).price, 5.5);
  });

  it("lets a viewer ask the assistant, which only ever reads", async () => {
    const viewer = await signedIn({ email: "viewer@example.com", role: "viewer" });
    const reply = await viewer.post("/api/chat").send({ message: "How were sales yesterday?" });
    assert.equal(reply.status, 200);
    assert.equal(reply.body.mode, "local");
    assert.ok(reply.body.reply.length > 0);
  });

  it("lets an administrator make changes", async () => {
    const admin = await signedIn();
    const created = await admin.post("/api/products").send(newProduct);
    assert.equal(created.status, 201);
    assert.equal(created.body.sku, "COF-AFFOGATO");
  });
});

describe("request validation", () => {
  it("names the field that is wrong", async () => {
    const admin = await signedIn();
    const response = await admin.post("/api/products").send({ ...newProduct, price: -1 });
    assert.equal(response.status, 400);
    assert.equal(response.body.code, "VALIDATION_ERROR");
    assert.equal(response.body.details[0].field, "price");
    assert.ok(response.body.requestId);
  });

  it("rejects unknown periods, reversed ranges and malformed identifiers", async () => {
    const admin = await signedIn();
    const bad = [
      "/api/sales/summary?period=fortnight",
      "/api/sales/summary?from=2026-12-10&to=2026-12-01",
      "/api/sales/summary?from=2026-02-30",
      "/api/sales/summary?branchId=1%20OR%201=1",
      "/api/orders/not-a-uuid",
      "/api/orders?page=0",
      "/api/orders?pageSize=100000",
    ];
    for (const url of bad) {
      const response = await admin.get(url);
      assert.equal(response.status, 400, url);
    }
  });

  it("treats search text as text, not as SQL or a wildcard", async () => {
    const catalogue = await seedCatalogue();
    const admin = await signedIn();
    const order = await admin.post("/api/orders").send({
      branchId: catalogue.branchId,
      channel: "takeaway",
      paymentMethod: "card",
      items: [{ productId: catalogue.flatWhite, quantity: 1 }],
    });
    assert.equal(order.status, 201);

    const search = async (term) =>
      (await admin.get(`/api/orders?period=today&search=${encodeURIComponent(term)}`)).body.total;

    assert.equal(await search(order.body.orderNumber), 1);
    assert.equal(await search("' OR '1'='1"), 0);
    assert.equal(await search("%"), 0);
    assert.equal(await search("_-______-_____"), 0);
    // The table is still there.
    assert.equal(await search("M-"), 1);
  });

  it("answers malformed and oversized bodies without a stack trace", async () => {
    const admin = await signedIn();

    const malformed = await admin
      .post("/api/products")
      .set("Content-Type", "application/json")
      .send('{"name": ');
    assert.equal(malformed.status, 400);
    assert.equal(malformed.body.error, "Request body is not valid JSON.");

    const oversized = await admin
      .post("/api/products")
      .send({ ...newProduct, description: "x".repeat(200_000) });
    assert.equal(oversized.status, 413);
    assert.equal(JSON.stringify(oversized.body).includes("at "), false);
  });
});

describe("the HTTP surface", () => {
  it("reports health without signing in", async () => {
    const response = await request().get("/health");
    assert.equal(response.status, 200);
    assert.equal(response.body.status, "ok");
    assert.equal(response.body.database, "up");
  });

  it("answers unknown routes in the same JSON shape as every other error", async () => {
    const response = await request().get("/api/nothing-here");
    assert.equal(response.status, 404);
    assert.deepEqual(Object.keys(response.body).sort(), ["code", "error", "requestId"]);
    assert.equal(response.headers["x-request-id"], response.body.requestId);
  });

  it("sends hardened headers and never lets business data be cached", async () => {
    const admin = await signedIn();
    const response = await admin.get("/api/products");

    assert.equal(response.headers["x-powered-by"], undefined);
    assert.equal(response.headers["x-content-type-options"], "nosniff");
    assert.match(response.headers["content-security-policy"], /default-src 'none'/);
    assert.match(response.headers["content-security-policy"], /frame-ancestors 'none'/);
    assert.equal(response.headers["referrer-policy"], "no-referrer");
    assert.equal(response.headers["cache-control"], "no-store");
  });

  it("shares responses with the web client's origin only", async () => {
    const own = await request().get("/health").set("Origin", TEST_ORIGIN);
    assert.equal(own.headers["access-control-allow-origin"], TEST_ORIGIN);
    assert.equal(own.headers["access-control-allow-credentials"], "true");

    const other = await request().get("/health").set("Origin", "https://evil.example");
    assert.equal(other.headers["access-control-allow-origin"], undefined);

    const preflight = await request()
      .options("/api/products")
      .set("Origin", "https://evil.example")
      .set("Access-Control-Request-Method", "DELETE");
    assert.equal(preflight.headers["access-control-allow-origin"], undefined);
  });

  it("keeps a caller's request id when it is well formed, and replaces it when it is not", async () => {
    const kept = await request().get("/health").set("X-Request-Id", "trace-1234abcd");
    assert.equal(kept.headers["x-request-id"], "trace-1234abcd");

    const replaced = await request().get("/health").set("X-Request-Id", "bad id\twith spaces");
    assert.notEqual(replaced.headers["x-request-id"], "bad id\twith spaces");
    assert.match(replaced.headers["x-request-id"], /^[0-9a-f-]{36}$/);
  });
});
