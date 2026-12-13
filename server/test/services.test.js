import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { createApp } from "../src/app.js";
import { Service } from "../src/models/Service.js";
import { signAuthToken } from "../src/utils/jwt.js";

const config = {
  jwtSecret: "a-secure-test-secret-that-is-at-least-32-characters",
  jwtExpiresInSeconds: 3600,
  clientOrigin: "http://localhost:5173",
  nodeEnv: "test",
  cookieSameSite: "lax",
};

const ids = {
  admin: "000000000000000000000001",
  engineer: "000000000000000000000002",
  referenced: "000000000000000000000010",
};

const users = [
  { _id: ids.admin, id: ids.admin, role: "Admin" },
  { _id: ids.engineer, id: ids.engineer, role: "Engineer" },
];

function matches(service, filter) {
  return Object.entries(filter).every(([field, expected]) => {
    if (expected && typeof expected === "object" && "$regex" in expected) {
      return new RegExp(expected.$regex, expected.$options).test(service[field]);
    }
    return service[field] === expected;
  });
}

function createModels() {
  const serviceRecords = new Map();
  const incidentRecords = new Map([[ids.referenced, { service: ids.referenced }]]);
  const UserModel = {
    async findById(id) {
      return users.find((user) => user._id === String(id)) ?? null;
    },
  };
  let nextId = 100;
  const makeService = (fields) => {
    const id = fields._id ?? (nextId++).toString(16).padStart(24, "0");
    const existing = serviceRecords.get(id);
    const service = {
      ...existing,
      ...fields,
      _id: id,
      async save() {
        const duplicate = [...serviceRecords.values()].find((item) =>
          item._id !== id && item.name === service.name.trim().toLowerCase());
        if (duplicate) {
          const error = new Error("duplicate key");
          error.code = 11000;
          throw error;
        }
        service.name = service.name.trim().toLowerCase();
        serviceRecords.set(id, service);
        return service;
      },
    };
    serviceRecords.set(id, service);
    return service;
  };
  const ServiceModel = {
    async create(fields) {
      const name = fields.name.trim().toLowerCase();
      if ([...serviceRecords.values()].some((service) => service.name === name)) {
        const error = new Error("duplicate key");
        error.code = 11000;
        throw error;
      }
      return makeService({
        status: "Operational",
        description: "",
        ...fields,
        name,
      });
    },
    async findById(id) {
      return serviceRecords.get(String(id)) ?? null;
    },
    async findByIdAndDelete(id) {
      const service = serviceRecords.get(String(id)) ?? null;
      serviceRecords.delete(String(id));
      return service;
    },
    find(filter) {
      let records = [...serviceRecords.values()].filter((service) => matches(service, filter));
      const query = {
        sort(fields) {
          records.sort((left, right) => {
            for (const [field, direction] of Object.entries(fields)) {
              const comparison = String(left[field]).localeCompare(String(right[field]));
              if (comparison) return comparison * direction;
            }
            return 0;
          });
          return query;
        },
        skip(count) {
          records = records.slice(count);
          return query;
        },
        limit(count) {
          records = records.slice(0, count);
          return query;
        },
        then(resolve, reject) {
          return Promise.resolve(records).then(resolve, reject);
        },
      };
      return query;
    },
    async countDocuments(filter) {
      return [...serviceRecords.values()].filter((service) => matches(service, filter)).length;
    },
    records: serviceRecords,
  };
  const IncidentModel = {
    async countDocuments(filter) {
      return [...incidentRecords.values()].filter((incident) => incident.service === filter.service).length;
    },
    records: incidentRecords,
  };
  return { UserModel, ServiceModel, IncidentModel };
}

async function startServer(t) {
  const models = createModels();
  const app = createApp(config, models);
  const server = app.listen(0);
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const tokens = Object.fromEntries(users.map((user) => [
    user.role.toLowerCase(),
    signAuthToken(user._id, { secret: config.jwtSecret, expiresInSeconds: config.jwtExpiresInSeconds }),
  ]));
  return {
    ...models,
    request(path, { method = "GET", body, as, headers = {} } = {}) {
      return fetch(`http://127.0.0.1:${server.address().port}${path}`, {
        method,
        headers: {
          Origin: config.clientOrigin,
          ...(as ? { Cookie: `cloudops_token=${tokens[as]}` } : {}),
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    },
  };
}

test("Service schema includes normalized unique names, optional descriptions, status defaults, and timestamps", () => {
  assert.equal(Service.schema.path("name").options.unique, true);
  assert.equal(Service.schema.path("name").options.lowercase, true);
  assert.equal(Service.schema.path("description").options.default, "");
  assert.deepEqual(Service.schema.path("status").enumValues, ["Operational", "Degraded", "Maintenance"]);
  assert.equal(new Service({ name: "API" }).name, "api");
  assert.equal(new Service({ name: "API" }).status, "Operational");
  assert.equal(Service.schema.options.timestamps, true);
});

test("service endpoints require authentication and Engineers have read-only access", async (t) => {
  const { request } = await startServer(t);
  for (const [method, body] of [
    ["GET"],
    ["POST", { name: "API" }],
    ["PATCH", { name: "Updated" }],
    ["DELETE"],
  ]) {
    const path = ["GET", "POST"].includes(method)
      ? "/api/services"
      : "/api/services/000000000000000000000010";
    assert.equal((await request(path, { method, body })).status, 401);
  }

  assert.equal((await request("/api/services", {
    method: "POST", as: "engineer", body: { name: "API" },
  })).status, 403);
  assert.equal((await request("/api/services/000000000000000000000010", {
    method: "PATCH", as: "engineer", body: { status: "Degraded" },
  })).status, 403);
  assert.equal((await request("/api/services/000000000000000000000010", {
    method: "DELETE", as: "engineer",
  })).status, 403);
  assert.equal((await request("/api/services", { as: "engineer" })).status, 200);
});

test("Admins can create, read, update, and delete services", async (t) => {
  const { request } = await startServer(t);
  const created = await request("/api/services", {
    method: "POST",
    as: "admin",
    body: { name: "  API Gateway ", description: "Public API", status: "Degraded" },
  });
  assert.equal(created.status, 201);
  const service = (await created.json()).service;
  assert.equal(service.name, "api gateway");
  assert.equal(service.status, "Degraded");
  assert.equal((await request(`/api/services/${service._id}`, { as: "engineer" })).status, 200);

  const updated = await request(`/api/services/${service._id}`, {
    method: "PATCH",
    as: "admin",
    body: { name: "Core API", status: "Maintenance" },
  });
  assert.equal(updated.status, 200);
  assert.equal((await updated.json()).service.name, "core api");
  assert.equal((await request(`/api/services/${service._id}`, {
    method: "DELETE", as: "admin",
  })).status, 204);
  assert.equal((await request(`/api/services/${service._id}`, { as: "admin" })).status, 404);
});

test("service creation rejects duplicate normalized names with 409", async (t) => {
  const { request } = await startServer(t);
  assert.equal((await request("/api/services", {
    method: "POST", as: "admin", body: { name: " API " },
  })).status, 201);
  const duplicate = await request("/api/services", {
    method: "POST", as: "admin", body: { name: "api" },
  });
  assert.equal(duplicate.status, 409);
  assert.deepEqual(await duplicate.json(), {
    error: { message: "A service with this name already exists." },
  });
});

test("service create and update validate fields and enum values", async (t) => {
  const { request } = await startServer(t);
  for (const body of [
    {},
    { name: "x" },
    { name: "API", unknown: "field" },
    { name: "API", status: "Unknown" },
    { name: "API", description: 4 },
  ]) {
    assert.equal((await request("/api/services", { method: "POST", as: "admin", body })).status, 400);
  }
  const create = await request("/api/services", {
    method: "POST", as: "admin", body: { name: "API" },
  });
  const service = (await create.json()).service;
  for (const body of [{}, { status: "Unknown" }, { name: "other", unexpected: true }]) {
    assert.equal((await request(`/api/services/${service._id}`, {
      method: "PATCH", as: "admin", body,
    })).status, 400);
  }
  assert.equal((await request("/api/services/not-an-id", { as: "admin" })).status, 400);
  assert.equal((await request("/api/services/000000000000000000000099", { as: "admin" })).status, 404);
});

test("service listing supports status filtering, escaped name search, pagination, and total counts", async (t) => {
  const { request } = await startServer(t);
  for (const body of [
    { name: "API gateway", status: "Operational" },
    { name: "API worker", status: "Degraded" },
    { name: "Database", status: "Operational" },
  ]) {
    assert.equal((await request("/api/services", { method: "POST", as: "admin", body })).status, 201);
  }

  const firstPage = await request("/api/services?q=API&limit=1&page=1", { as: "engineer" });
  const result = await firstPage.json();
  assert.equal(result.services.length, 1);
  assert.deepEqual(result.pagination, { page: 1, limit: 1, totalItems: 2, totalPages: 2 });
  const filtered = await request("/api/services?status=Degraded", { as: "admin" });
  assert.equal((await filtered.json()).pagination.totalItems, 1);
  const escaped = await request("/api/services?q=API.*", { as: "admin" });
  assert.equal((await escaped.json()).pagination.totalItems, 0);

  for (const query of ["?unknown=x", "?status=Unknown", "?page=0", "?limit=101", "?limit=1.5"]) {
    assert.equal((await request(`/api/services${query}`, { as: "admin" })).status, 400);
  }
});

test("service deletion returns 409 and preserves a service referenced by incidents", async (t) => {
  const { request, ServiceModel, IncidentModel } = await startServer(t);
  const created = await request("/api/services", {
    method: "POST", as: "admin", body: { name: "Referenced service" },
  });
  const service = (await created.json()).service;
  const incidentId = "000000000000000000000010";
  IncidentModel.records.set(incidentId, { service: service._id });

  const response = await request(`/api/services/${service._id}`, { method: "DELETE", as: "admin" });
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), {
    error: { message: "Service cannot be deleted while incidents reference it." },
  });
  assert.ok(ServiceModel.records.has(service._id));
});

test("service deletion succeeds for unreferenced services", async (t) => {
  const { request } = await startServer(t);
  const created = await request("/api/services", {
    method: "POST", as: "admin", body: { name: "Unused" },
  });
  const service = (await created.json()).service;
  assert.equal((await request(`/api/services/${service._id}`, {
    method: "DELETE", as: "admin",
  })).status, 204);
});

test("mutating service requests reject foreign origins", async (t) => {
  const { request } = await startServer(t);
  const response = await request("/api/services", {
    method: "POST",
    as: "admin",
    body: { name: "API" },
    headers: { Origin: "https://foreign.example" },
  });
  assert.equal(response.status, 403);
});
