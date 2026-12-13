import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { createApp } from "../src/app.js";
import { Incident } from "../src/models/Incident.js";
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
  otherEngineer: "000000000000000000000003",
  service: "000000000000000000000010",
  otherService: "000000000000000000000011",
};

const users = [
  { _id: ids.admin, id: ids.admin, name: "Admin", role: "Admin" },
  { _id: ids.engineer, id: ids.engineer, name: "Engineer", role: "Engineer" },
  { _id: ids.otherEngineer, id: ids.otherEngineer, name: "Other Engineer", role: "Engineer" },
];

function matches(record, filter) {
  return Object.entries(filter).every(([key, expected]) => {
    if (key === "$and") return expected.every((item) => matches(record, item));
    if (key === "$or") return expected.some((item) => matches(record, item));
    const actual = record[key];
    if (expected && typeof expected === "object" && "$regex" in expected) {
      return new RegExp(expected.$regex, expected.$options).test(String(actual ?? ""));
    }
    return String(actual) === String(expected);
  });
}

function createModels() {
  const userRecords = new Map(users.map((user) => [user._id, user]));
  const serviceRecords = new Map([
    [ids.service, { _id: ids.service, name: "api" }],
    [ids.otherService, { _id: ids.otherService, name: "database" }],
  ]);
  const incidentRecords = new Map();
  let nextIncidentId = 100;

  const UserModel = {
    async findById(id) {
      return userRecords.get(String(id)) ?? null;
    },
  };
  const ServiceModel = {
    async findById(id) {
      return serviceRecords.get(String(id)) ?? null;
    },
  };
  const makeIncident = (fields) => {
    const id = fields._id ?? (nextIncidentId++).toString(16).padStart(24, "0");
    const existing = incidentRecords.get(id);
    const incident = {
      ...existing,
      ...fields,
      _id: id,
      createdAt: existing?.createdAt ?? new Date("2026-01-01T00:00:00.000Z"),
      updatedAt: new Date("2026-01-01T00:00:00.000Z"),
      async save() {
        incidentRecords.set(id, incident);
        return incident;
      },
    };
    incidentRecords.set(id, incident);
    return incident;
  };
  const IncidentModel = {
    async create(fields) {
      return makeIncident({
        status: "Open",
        assignedEngineer: null,
        ...fields,
      });
    },
    async findById(id) {
      return incidentRecords.get(String(id)) ?? null;
    },
    async findByIdAndDelete(id) {
      const incident = incidentRecords.get(String(id)) ?? null;
      incidentRecords.delete(String(id));
      return incident;
    },
    find(filter) {
      let records = [...incidentRecords.values()].filter((incident) => matches(incident, filter));
      const query = {
        sort(fields) {
          records = records.sort((left, right) => {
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
      return [...incidentRecords.values()].filter((incident) => matches(incident, filter)).length;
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
    user.role === "Admin" ? "admin" : (user._id === ids.engineer ? "engineer" : "otherEngineer"),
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

const validIncident = (overrides = {}) => ({
  title: "API latency",
  description: "Elevated response times for API requests.",
  severity: "High",
  service: ids.service,
  ...overrides,
});

async function createIncident(request, as = "engineer", body = validIncident()) {
  const response = await request("/api/incidents", { method: "POST", as, body });
  assert.equal(response.status, 201);
  return (await response.json()).incident;
}

test("Incident and Service schemas model references, timestamps, severity, status, and unique service names", () => {
  assert.equal(Service.schema.path("name").options.unique, true);
  assert.equal(Service.schema.path("name").options.lowercase, true);
  assert.equal(Incident.schema.path("service").options.ref, "Service");
  assert.equal(Incident.schema.path("createdBy").options.ref, "User");
  assert.equal(Incident.schema.path("assignedEngineer").options.ref, "User");
  assert.deepEqual(Incident.schema.path("severity").enumValues, ["Low", "Medium", "High", "Critical"]);
  assert.deepEqual(Incident.schema.path("status").enumValues, ["Open", "Investigating", "Resolved"]);
  assert.equal(new Incident({}).status, "Open");
  assert.equal(Incident.schema.options.timestamps, true);
  assert.equal(Service.schema.options.timestamps, true);
});

test("incident endpoints require authentication", async (t) => {
  const { request } = await startServer(t);
  for (const [path, method, body] of [
    ["/api/incidents", "GET"],
    ["/api/incidents", "POST", validIncident()],
    ["/api/incidents/000000000000000000000100", "GET"],
    ["/api/incidents/000000000000000000000100", "PATCH", { status: "Resolved" }],
    ["/api/incidents/000000000000000000000100", "DELETE"],
  ]) {
    const response = await request(path, { method, body });
    assert.equal(response.status, 401, `${method} ${path}`);
  }
});

test("engineers create incidents with server-assigned creator and default status", async (t) => {
  const { request } = await startServer(t);
  const incident = await createIncident(request);
  assert.equal(incident.createdBy, ids.engineer);
  assert.equal(incident.status, "Open");
  assert.equal(incident.assignedEngineer, null);
});

test("admins can create and assign only existing Engineers", async (t) => {
  const { request } = await startServer(t);
  const incident = await createIncident(request, "admin", validIncident({ assignedEngineer: ids.engineer }));
  assert.equal(incident.createdBy, ids.admin);
  assert.equal(incident.assignedEngineer, ids.engineer);

  for (const assignedEngineer of ["000000000000000000000099", ids.admin, "bad-id"]) {
    const response = await request("/api/incidents", {
      method: "POST",
      as: "admin",
      body: validIncident({ assignedEngineer }),
    });
    assert.equal(response.status, 400);
  }
});

test("creation rejects invalid bodies, severities, and nonexistent service references", async (t) => {
  const { request } = await startServer(t);
  for (const body of [
    { ...validIncident(), unexpected: true },
    validIncident({ title: "x" }),
    validIncident({ severity: "Urgent" }),
    validIncident({ service: "000000000000000000000099" }),
    validIncident({ service: "not-an-id" }),
    validIncident({ status: "Resolved" }),
  ]) {
    const response = await request("/api/incidents", { method: "POST", as: "engineer", body });
    assert.equal(response.status, 400);
    assert.deepEqual(Object.keys(await response.json()), ["error"]);
  }

  const forbiddenAssignment = await request("/api/incidents", {
    method: "POST",
    as: "engineer",
    body: validIncident({ assignedEngineer: ids.otherEngineer }),
  });
  assert.equal(forbiddenAssignment.status, 400);
});

test("engineers read only incidents they created or are assigned to; admins read all", async (t) => {
  const { request } = await startServer(t);
  const owned = await createIncident(request, "engineer");
  const assigned = await createIncident(request, "admin", validIncident({ assignedEngineer: ids.engineer }));
  const privateIncident = await createIncident(request, "otherEngineer", validIncident({ title: "Private incident" }));

  assert.equal((await request(`/api/incidents/${owned._id}`, { as: "engineer" })).status, 200);
  assert.equal((await request(`/api/incidents/${assigned._id}`, { as: "engineer" })).status, 200);
  assert.equal((await request(`/api/incidents/${privateIncident._id}`, { as: "engineer" })).status, 404);
  assert.equal((await request(`/api/incidents/${privateIncident._id}`, { as: "admin" })).status, 200);

  const engineerList = await request("/api/incidents", { as: "engineer" });
  assert.equal((await engineerList.json()).pagination.totalItems, 2);
});

test("engineers may update status and description only on incidents they created or are assigned to", async (t) => {
  const { request } = await startServer(t);
  const owned = await createIncident(request);
  const assigned = await createIncident(request, "admin", validIncident({ assignedEngineer: ids.engineer }));
  const privateIncident = await createIncident(request, "otherEngineer");

  const update = await request(`/api/incidents/${owned._id}`, {
    method: "PATCH",
    as: "engineer",
    body: { status: "Investigating", description: "Response time investigation started." },
  });
  assert.equal(update.status, 200);
  assert.equal((await update.json()).incident.status, "Investigating");
  assert.equal((await request(`/api/incidents/${assigned._id}`, {
    method: "PATCH", as: "engineer", body: { status: "Resolved" },
  })).status, 200);
  assert.equal((await request(`/api/incidents/${privateIncident._id}`, {
    method: "PATCH", as: "engineer", body: { status: "Resolved" },
  })).status, 404);

  for (const body of [{ title: "Changed title" }, { assignedEngineer: ids.otherEngineer }, { service: ids.otherService }]) {
    const response = await request(`/api/incidents/${owned._id}`, { method: "PATCH", as: "engineer", body });
    assert.equal(response.status, 400);
  }
  assert.equal((await request(`/api/incidents/${owned._id}`, {
    method: "PATCH", as: "engineer", body: { status: "Invalid" },
  })).status, 400);
});

test("admins can update incident fields and invalid references are rejected", async (t) => {
  const { request } = await startServer(t);
  const incident = await createIncident(request, "admin");

  const changed = await request(`/api/incidents/${incident._id}`, {
    method: "PATCH",
    as: "admin",
    body: {
      title: "Database outage",
      severity: "Critical",
      service: ids.otherService,
      assignedEngineer: ids.otherEngineer,
    },
  });
  assert.equal(changed.status, 200);
  assert.equal((await changed.json()).incident.severity, "Critical");

  for (const body of [
    { service: "000000000000000000000099" },
    { assignedEngineer: "000000000000000000000099" },
    { assignedEngineer: ids.admin },
    { assignedEngineer: "invalid" },
    { status: "Closed" },
  ]) {
    const response = await request(`/api/incidents/${incident._id}`, { method: "PATCH", as: "admin", body });
    assert.equal(response.status, 400);
  }
});

test("engineers cannot delete incidents and admins can delete them", async (t) => {
  const { request } = await startServer(t);
  const incident = await createIncident(request);

  assert.equal((await request(`/api/incidents/${incident._id}`, { method: "DELETE", as: "engineer" })).status, 403);
  assert.equal((await request(`/api/incidents/${incident._id}`, { method: "DELETE", as: "admin" })).status, 204);
  assert.equal((await request(`/api/incidents/${incident._id}`, { as: "admin" })).status, 404);
  assert.equal((await request("/api/incidents/000000000000000000000099", {
    method: "DELETE", as: "admin",
  })).status, 404);
});

test("incident listing applies filters, escaped text search, scoped results, and total-count pagination", async (t) => {
  const { request } = await startServer(t);
  await createIncident(request, "engineer", validIncident({ title: "API latency", severity: "High" }));
  await createIncident(request, "engineer", validIncident({
    title: "Database recovery",
    description: "The database recovered after restart.",
    severity: "Critical",
    service: ids.otherService,
  }));
  await createIncident(request, "admin", validIncident({ title: "API gateway failure", severity: "High" }));
  await createIncident(request, "otherEngineer", validIncident({ title: "API private", severity: "High" }));

  const page = await request("/api/incidents?severity=High&q=API&page=1&limit=1", { as: "admin" });
  assert.equal(page.status, 200);
  const pageBody = await page.json();
  assert.equal(pageBody.incidents.length, 1);
  assert.deepEqual(pageBody.pagination, { page: 1, limit: 1, totalItems: 3, totalPages: 3 });

  const nextPage = await request("/api/incidents?severity=High&q=API&page=2&limit=1", { as: "admin" });
  assert.notEqual((await nextPage.json()).incidents[0]._id, pageBody.incidents[0]._id);
  const serviceFiltered = await request(`/api/incidents?service=${ids.otherService}&status=Open`, { as: "admin" });
  assert.equal((await serviceFiltered.json()).pagination.totalItems, 1);

  const engineerSearch = await request("/api/incidents?q=API", { as: "engineer" });
  assert.equal((await engineerSearch.json()).pagination.totalItems, 1);
  const escapedSearch = await request("/api/incidents?q=API.*", { as: "admin" });
  assert.equal((await escapedSearch.json()).pagination.totalItems, 0);
});

test("incident listing rejects invalid query fields, values, and pagination bounds", async (t) => {
  const { request } = await startServer(t);
  for (const query of [
    "?unknown=value",
    "?severity=urgent",
    "?status=Closed",
    "?service=not-an-id",
    "?page=0",
    "?page=1.5",
    "?limit=101",
    "?limit=0",
    `?page=${Number.MAX_SAFE_INTEGER}`,
    `?q=${"a".repeat(101)}`,
  ]) {
    const response = await request(`/api/incidents${query}`, { as: "admin" });
    assert.equal(response.status, 400, query);
  }
});

test("incident detail and update reject invalid IDs and malformed update bodies", async (t) => {
  const { request } = await startServer(t);
  for (const [method, body] of [["GET"], ["PATCH", { status: "Resolved" }], ["DELETE"]]) {
    const response = await request("/api/incidents/not-an-id", { method, body, as: "admin" });
    assert.equal(response.status, 400);
  }
  const incident = await createIncident(request);
  for (const body of [null, [], {}, { unexpected: "field" }, { description: 12 }]) {
    const response = await request(`/api/incidents/${incident._id}`, {
      method: "PATCH", as: "admin", body,
    });
    assert.equal(response.status, 400);
  }
});

test("state-changing incident operations reject foreign origins", async (t) => {
  const { request } = await startServer(t);
  const response = await request("/api/incidents", {
    method: "POST",
    as: "engineer",
    body: validIncident(),
    headers: { Origin: "https://foreign.example" },
  });
  assert.equal(response.status, 403);
});
