import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { createApp } from "../src/app.js";
import { parseConfig } from "../src/config/env.js";
import { requireSameOrigin } from "../src/middleware/requireSameOrigin.js";
import { startServer } from "../server.js";

test("configuration requires a MongoDB URI and defaults PORT to 5000", () => {
  assert.throws(() => parseConfig({}), /MONGODB_URI/);
  assert.throws(() => parseConfig({ MONGODB_URI: "https://example.com" }), /MONGODB_URI/);
  assert.deepEqual(
    parseConfig({
      MONGODB_URI: "mongodb://localhost/test",
      JWT_SECRET: "a".repeat(32),
    }),
    {
      mongoUri: "mongodb://localhost/test",
      port: 5000,
      jwtSecret: "a".repeat(32),
      jwtExpiresInSeconds: 3600,
      clientOrigin: "http://localhost:5173",
      nodeEnv: "development",
      cookieSameSite: "lax",
    },
  );
});

test("configuration rejects invalid ports", () => {
  for (const PORT of ["0", "65536", "abc", "1.5"]) {
    assert.throws(
      () => parseConfig({ MONGODB_URI: "mongodb://localhost/test", JWT_SECRET: "a".repeat(32), PORT }),
      /PORT/,
    );
  }
});

test("configuration validates JWT, origin, environment, and cookie settings without exposing secrets", () => {
  const baseEnv = {
    MONGODB_URI: "mongodb://localhost/test",
    JWT_SECRET: "a".repeat(32),
  };

  for (const [env, expected] of [
    [{ ...baseEnv, JWT_SECRET: "too-short" }, /JWT_SECRET/],
    [{ ...baseEnv, JWT_EXPIRES_IN_SECONDS: "0" }, /JWT_EXPIRES_IN_SECONDS/],
    [{ ...baseEnv, CLIENT_ORIGIN: "https://example.com/path" }, /CLIENT_ORIGIN/],
    [{ ...baseEnv, NODE_ENV: "staging" }, /NODE_ENV/],
    [{ ...baseEnv, AUTH_COOKIE_SAME_SITE: "invalid" }, /AUTH_COOKIE_SAME_SITE/],
    [{ ...baseEnv, AUTH_COOKIE_SAME_SITE: "none" }, /requires NODE_ENV=production/],
  ]) {
    assert.throws(() => parseConfig(env), expected);
  }

  assert.throws(
    () => parseConfig({ ...baseEnv, JWT_SECRET: "sensitive-short-value" }),
    (error) => !error.message.includes("sensitive-short-value"),
  );

  assert.equal(
    parseConfig({
      ...baseEnv,
      NODE_ENV: "production",
      AUTH_COOKIE_SAME_SITE: "none",
      JWT_EXPIRES_IN_SECONDS: "7200",
      CLIENT_ORIGIN: "https://cloudops.example",
    }).cookieSameSite,
    "none",
  );
});

test("same-origin middleware permits the configured Origin or Referer and rejects absent or foreign origins", () => {
  const allowedOrigin = "http://localhost:5173";
  const middleware = requireSameOrigin(allowedOrigin);
  const invoke = (headers) => {
    let statusCode;
    let responseBody;
    let nextCalled = false;
    middleware(
      { get: (name) => headers[name.toLowerCase()] },
      {
        status: (status) => {
          statusCode = status;
          return {
            json: (body) => {
              responseBody = body;
            },
          };
        },
      },
      () => {
        nextCalled = true;
      },
    );
    return { statusCode, responseBody, nextCalled };
  };

  assert.equal(invoke({ origin: allowedOrigin }).nextCalled, true);
  assert.equal(invoke({ referer: `${allowedOrigin}/login` }).nextCalled, true);
  assert.deepEqual(invoke({ origin: "https://untrusted.example" }), {
    statusCode: 403,
    responseBody: { error: { message: "Request origin is not allowed." } },
    nextCalled: false,
  });
  assert.equal(invoke({}).statusCode, 403);
});

test("health and centralized error routes return safe JSON responses", async (t) => {
  const config = parseConfig({
    MONGODB_URI: "mongodb://localhost/test",
    JWT_SECRET: "a".repeat(32),
  });
  const app = createApp(config);
  const server = app.listen(0);
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const health = await fetch(`${baseUrl}/health`, {
    headers: { Origin: config.clientOrigin },
  });
  assert.equal(health.status, 503);
  assert.equal(health.headers.get("access-control-allow-origin"), config.clientOrigin);
  assert.equal(health.headers.get("access-control-allow-credentials"), "true");
  assert.deepEqual(await health.json(), { status: "unavailable" });

  const missing = await fetch(`${baseUrl}/unknown`, {
    headers: { Origin: "https://untrusted.example" },
  });
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get("access-control-allow-origin"), null);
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
