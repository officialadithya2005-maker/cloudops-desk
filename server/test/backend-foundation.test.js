import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { createApp } from "../src/app.js";
import { parseConfig } from "../src/config/env.js";
import { startServer } from "../server.js";

test("configuration requires a MongoDB URI and defaults PORT to 5000", () => {
  assert.throws(() => parseConfig({}), /MONGODB_URI/);
  assert.throws(() => parseConfig({ MONGODB_URI: "https://example.com" }), /MONGODB_URI/);
  assert.deepEqual(parseConfig({ MONGODB_URI: "mongodb://localhost/test" }), {
    mongoUri: "mongodb://localhost/test",
    port: 5000,
  });
});

test("configuration rejects invalid ports", () => {
  for (const PORT of ["0", "65536", "abc", "1.5"]) {
    assert.throws(
      () => parseConfig({ MONGODB_URI: "mongodb://localhost/test", PORT }),
      /PORT/,
    );
  }
});

test("health and centralized error routes return safe JSON responses", async (t) => {
  const app = createApp();
  const server = app.listen(0);
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const health = await fetch(`${baseUrl}/health`);
  assert.equal(health.status, 503);
  assert.deepEqual(await health.json(), { status: "unavailable" });

  const missing = await fetch(`${baseUrl}/unknown`);
  assert.equal(missing.status, 404);
  assert.deepEqual(await missing.json(), { error: { message: "Not found" } });
});

test("database connection completes before the HTTP listener starts", async () => {
  const events = [];
  const config = { mongoUri: "mongodb://localhost/test", port: 5000 };
  const server = { close: (callback) => callback() };
  const result = await startServer({
    config,
    connect: async (uri) => {
      assert.equal(uri, config.mongoUri);
      events.push("connected");
    },
    disconnect: async () => events.push("disconnected"),
    app: {},
    listenOnPort: async (_app, port) => {
      assert.equal(port, config.port);
      events.push("listening");
      return server;
    },
    registerSignals: false,
  });

  assert.deepEqual(events, ["connected", "listening"]);
  await result.shutdown();
  assert.deepEqual(events, ["connected", "listening", "disconnected"]);
});
