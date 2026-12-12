import assert from "node:assert/strict";
import { once } from "node:events";
import jwt from "jsonwebtoken";
import test from "node:test";
import { createApp } from "../src/app.js";
import { User } from "../src/models/User.js";
import { authorizeRoles } from "../src/middleware/authenticate.js";
import { AUTH_COOKIE_NAME, clearAuthCookie, setAuthCookie } from "../src/utils/authCookie.js";
import { signAuthToken, verifyAuthToken } from "../src/utils/jwt.js";
import { hashPassword, verifyPassword } from "../src/utils/password.js";

const testConfig = {
  jwtSecret: "a-secure-test-secret-that-is-at-least-32-characters",
  jwtExpiresInSeconds: 3600,
  clientOrigin: "http://localhost:5173",
  nodeEnv: "test",
  cookieSameSite: "lax",
};

function createFakeUserModel(initialUsers = []) {
  const users = new Map(initialUsers.map((user) => [user.email, user]));
  const query = (value) => ({
    select: async () => value,
    then: (resolve, reject) => Promise.resolve(value).then(resolve, reject),
  });

  return {
    users,
    findOne({ email }) {
      return query(users.get(email) ?? null);
    },
    async findById(id) {
      return [...users.values()].find((user) => user.id === id) ?? null;
    },
    async create(fields) {
      if (users.has(fields.email)) {
        const error = new Error("duplicate key");
        error.code = 11000;
        throw error;
      }

      const user = {
        ...fields,
        id: `user-${users.size + 1}`,
        createdAt: new Date("2026-01-01T00:00:00.000Z"),
        toSafeProfile() {
          return {
            id: this.id,
            name: this.name,
            email: this.email,
            role: this.role,
            createdAt: this.createdAt,
          };
        },
      };
      users.set(user.email, user);
      return user;
    },
  };
}

async function startTestServer(t, userModel = createFakeUserModel()) {
  const app = createApp(testConfig, { UserModel: userModel });
  const server = app.listen(0);
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return {
    userModel,
    request(path, { method = "GET", body, headers = {} } = {}) {
      return fetch(`http://127.0.0.1:${server.address().port}${path}`, {
        method,
        headers: {
          Origin: testConfig.clientOrigin,
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    },
  };
}

async function register(request, overrides = {}) {
  return request("/api/auth/register", {
    method: "POST",
    body: {
      name: "Ada Lovelace",
      email: " ADA@example.com ",
      password: "correct-horse-battery",
      ...overrides,
    },
  });
}

test("password helpers hash passwords and compare without storing plaintext", async () => {
  const password = "correct-horse-battery";
  const passwordHash = await hashPassword(password);
  assert.notEqual(passwordHash, password);
  assert.equal(await verifyPassword(password, passwordHash), true);
  assert.equal(await verifyPassword("incorrect-password", passwordHash), false);
});

test("JWT helpers sign constrained tokens, verify signatures, and reject expiry", async () => {
  const token = signAuthToken("user-123", {
    secret: testConfig.jwtSecret,
    expiresInSeconds: 60,
  });
  const payload = verifyAuthToken(token, testConfig.jwtSecret);
  assert.equal(payload.sub, "user-123");
  assert.ok(payload.exp > payload.iat);
  assert.throws(() => verifyAuthToken(token, "wrong-test-secret"), /Invalid or expired/);

  const expiredToken = jwt.sign({ sub: "user-123" }, testConfig.jwtSecret, {
    algorithm: "HS256",
    expiresIn: -1,
  });
  assert.throws(() => verifyAuthToken(expiredToken, testConfig.jwtSecret), /Invalid or expired/);
});

test("auth cookie helpers use matching HttpOnly, SameSite, Secure, path, and expiry options", () => {
  const calls = [];
  const response = {
    cookie: (...args) => calls.push({ type: "set", args }),
    clearCookie: (...args) => calls.push({ type: "clear", args }),
  };
  const productionConfig = {
    ...testConfig,
    nodeEnv: "production",
    cookieSameSite: "none",
    jwtExpiresInSeconds: 600,
  };

  setAuthCookie(response, "signed-token", productionConfig);
  clearAuthCookie(response, productionConfig);

  assert.equal(calls[0].args[0], AUTH_COOKIE_NAME);
  assert.deepEqual(calls[0].args[2], {
    httpOnly: true,
    secure: true,
    sameSite: "none",
    path: "/api/auth",
    maxAge: 600000,
  });
  assert.equal(calls[1].args[0], AUTH_COOKIE_NAME);
  assert.deepEqual(calls[1].args[1], {
    httpOnly: true,
    secure: true,
    sameSite: "none",
    path: "/api/auth",
  });
});

test("User safe profile and JSON serialization never expose password hashes", () => {
  const user = new User({
    name: "Ada Lovelace",
    email: "ada@example.com",
    passwordHash: "bcrypt-hash",
  });

  assert.equal(user.role, "Engineer");
  assert.deepEqual(user.toSafeProfile(), {
    id: user.id,
    name: "Ada Lovelace",
    email: "ada@example.com",
    role: "Engineer",
    createdAt: undefined,
  });
  assert.equal(JSON.stringify(user).includes("bcrypt-hash"), false);
  assert.equal(JSON.stringify(user.toSafeProfile()).includes("passwordHash"), false);
});

test("registration normalizes email, assigns Engineer, and never returns hashes", async (t) => {
  const { request, userModel } = await startTestServer(t);
  const response = await register(request);

  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.user.email, "ada@example.com");
  assert.equal(body.user.role, "Engineer");
  assert.equal(JSON.stringify(body).includes("passwordHash"), false);
  assert.equal(JSON.stringify(body).includes("correct-horse-battery"), false);
  assert.notEqual(userModel.users.get("ada@example.com").passwordHash, "correct-horse-battery");
});

test("registration rejects self-assigned roles and duplicate email addresses", async (t) => {
  const { request } = await startTestServer(t);

  const escalation = await register(request, { role: "Admin" });
  assert.equal(escalation.status, 400);

  assert.equal((await register(request)).status, 201);
  const duplicate = await register(request, { email: "ada@example.com" });
  assert.equal(duplicate.status, 409);
  assert.deepEqual(await duplicate.json(), {
    error: { message: "An account with this email already exists." },
  });
});

test("registration validates required fields and rejects oversized bcrypt inputs", async (t) => {
  const { request } = await startTestServer(t);
  for (const body of [
    { name: "A", email: "ada@example.com", password: "correct-horse-battery" },
    { name: "Ada Lovelace", email: "not-an-email", password: "correct-horse-battery" },
    { name: "Ada Lovelace", email: "ada@example.com", password: "short" },
    { name: "Ada Lovelace", email: "ada@example.com", password: "é".repeat(37) },
  ]) {
    const response = await request("/api/auth/register", { method: "POST", body });
    assert.equal(response.status, 400);
    assert.equal(typeof (await response.json()).error.message, "string");
  }
});

test("login rejects invalid credentials generically and sets a token only in an HttpOnly cookie", async (t) => {
  const { request } = await startTestServer(t);
  await register(request);

  for (const body of [
    { email: "missing@example.com", password: "correct-horse-battery" },
    { email: "ada@example.com", password: "wrong-password" },
  ]) {
    const response = await request("/api/auth/login", { method: "POST", body });
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: { message: "Invalid email or password." } });
  }

  const response = await request("/api/auth/login", {
    method: "POST",
    body: { email: " ADA@example.com ", password: "correct-horse-battery" },
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("set-cookie"), /HttpOnly/i);
  assert.match(response.headers.get("set-cookie"), /SameSite=Lax/i);
  assert.equal(JSON.stringify(await response.json()).includes(testConfig.jwtSecret), false);
});

test("database errors return a generic response without leaking internal details", async (t) => {
  const userModel = createFakeUserModel();
  userModel.findOne = async () => {
    throw new Error("mongodb://user:secret@internal-host/private");
  };
  const { request } = await startTestServer(t, userModel);
  const response = await register(request);

  assert.equal(response.status, 500);
  const body = await response.text();
  assert.equal(body.includes("secret"), false);
  assert.equal(body.includes("internal-host"), false);
  assert.equal(body, JSON.stringify({ error: { message: "Internal server error" } }));
});

test("logout clears the auth cookie and rejects foreign origins", async (t) => {
  const { request } = await startTestServer(t);
  const blocked = await request("/api/auth/logout", {
    method: "POST",
    headers: { Origin: "https://foreign.example" },
  });
  assert.equal(blocked.status, 403);

  const response = await request("/api/auth/logout", { method: "POST" });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("set-cookie"), /cloudops_token=/);
  assert.match(response.headers.get("set-cookie"), /Expires=/i);
  assert.match(response.headers.get("set-cookie"), /HttpOnly/i);
});

test("registration and login require the approved same-origin browser request", async (t) => {
  const { request } = await startTestServer(t);
  for (const path of ["/api/auth/register", "/api/auth/login"]) {
    const response = await request(path, {
      method: "POST",
      body: { name: "Ada", email: "ada@example.com", password: "correct-horse-battery" },
      headers: { Origin: "https://foreign.example" },
    });
    assert.equal(response.status, 403);
  }
});

test("current-user route rejects missing, invalid, and expired tokens and returns a safe profile", async (t) => {
  const { request, userModel } = await startTestServer(t);
  const missing = await request("/api/auth/me");
  assert.equal(missing.status, 401);

  for (const token of [
    "not-a-jwt",
    jwt.sign({ sub: "user-1" }, testConfig.jwtSecret, { algorithm: "HS256", expiresIn: -1 }),
  ]) {
    const invalid = await request("/api/auth/me", {
      headers: { Cookie: `${AUTH_COOKIE_NAME}=${token}` },
    });
    assert.equal(invalid.status, 401);
  }

  await register(request);
  const user = userModel.users.get("ada@example.com");
  const token = signAuthToken(user.id, {
    secret: testConfig.jwtSecret,
    expiresInSeconds: testConfig.jwtExpiresInSeconds,
  });
  const response = await request("/api/auth/me", {
    headers: { Cookie: `${AUTH_COOKIE_NAME}=${token}` },
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.user.email, "ada@example.com");
  assert.equal(JSON.stringify(body).includes("passwordHash"), false);
});

test("role authorization middleware rejects users without an allowed role", async () => {
  const middleware = authorizeRoles("Admin");
  let receivedError;
  await middleware({ user: { role: "Engineer" } }, {}, (error) => {
    receivedError = error;
  });
  assert.equal(receivedError.statusCode, 403);
});
