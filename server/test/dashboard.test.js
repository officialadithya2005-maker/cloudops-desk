import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { createApp } from "../src/app.js";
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
  anotherEngineer: "000000000000000000000003",
  service: "000000000000000000000010",
};

const users = [
  { _id: ids.admin, id: ids.admin, role: "Admin" },
  { _id: ids.engineer, id: ids.engineer, role: "Engineer" },
  { _id: ids.anotherEngineer, id: ids.anotherEngineer, role: "Engineer" },
];

const incidents = [
  {
    _id: "000000000000000000000101",
    title: "Owned open",
    severity: "Low",
    status: "Open",
    createdBy: ids.engineer,
    assignedEngineer: null,
    service: ids.service,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
  },
  {
    _id: "000000000000000000000102",
    title: "Assigned critical",
    severity: "Critical",
    status: "Investigating",
    createdBy: ids.anotherEngineer,
    assignedEngineer: ids.engineer,
    service: ids.service,
    createdAt: new Date("2026-01-03T00:00:00.000Z"),
  },
  {
    _id: "000000000000000000000103",
    title: "Other resolved",
    severity: "High",
    status: "Resolved",
    createdBy: ids.anotherEngineer,
    assignedEngineer: null,
    service: ids.service,
    createdAt: new Date("2026-01-02T00:00:00.000Z"),
  },
];

function groupBy(records, key) {
  const counts = new Map();
  for (const record of records) counts.set(record[key], (counts.get(record[key]) ?? 0) + 1);
  return [...counts].map(([_id, count]) => ({ _id, count }));
}

function createModels() {
  const UserModel = {
    async findById(id) {
      return users.find((user) => user._id === String(id)) ?? null;
    },
  };
  const IncidentModel = {
    pipelines: [],
    async aggregate(pipeline) {
      this.pipelines.push(pipeline);
      const match = pipeline[0].$match;
      const scoped = match.$or
        ? incidents.filter((incident) =>
          match.$or.some((condition) => incident[Object.keys(condition)[0]] === Object.values(condition)[0]))
        : incidents;
      const facet = pipeline[1].$facet;
      const recentLimit = facet.recent.find((stage) => stage.$limit).$limit;
      return [{
        totals: scoped.length ? [{ total: scoped.length }] : [],
        byStatus: groupBy(scoped, "status"),
        bySeverity: groupBy(scoped, "severity"),
        recent: [...scoped]
          .sort((a, b) => b.createdAt - a.createdAt || b._id.localeCompare(a._id))
          .slice(0, recentLimit)
          .map(({ _id, title, severity, status, service, createdAt }) => ({
            _id, title, severity, status,
            service: { _id: service, name: "api" },
            createdAt,
          })),
      }];
    },
  };
  const ServiceModel = {
    collection: { name: "services" },
    pipelines: [],
    async aggregate(pipeline) {
      this.pipelines.push(pipeline);
      return [{
        totals: [{ total: 2 }],
        byStatus: [
          { _id: "Operational", count: 1 },
          { _id: "Degraded", count: 1 },
        ],
      }];
    },
  };
  return { UserModel, IncidentModel, ServiceModel };
}

async function startServer(t) {
  const models = createModels();
  const app = createApp(config, models);
  const server = app.listen(0);
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const tokens = Object.fromEntries(users.map((user) => [
    user.role === "Admin" ? "admin" : (user._id === ids.engineer ? "engineer" : "anotherEngineer"),
    signAuthToken(user._id, { secret: config.jwtSecret, expiresInSeconds: config.jwtExpiresInSeconds }),
  ]));
  return {
    ...models,
    request({ as, headers = {} } = {}) {
      return fetch(`http://127.0.0.1:${server.address().port}/api/dashboard/summary`, {
        headers: {
          ...(as ? { Cookie: `cloudops_token=${tokens[as]}` } : {}),
          ...headers,
        },
      });
    },
  };
}

test("dashboard summary requires authentication", async (t) => {
  const { request } = await startServer(t);
  const response = await request();
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: { message: "Authentication required." } });
});

test("Admin dashboard metrics are global and zero-fill all status and severity buckets", async (t) => {
  const { request, IncidentModel, ServiceModel } = await startServer(t);
  const response = await request({ as: "admin" });
  assert.equal(response.status, 200);
  const body = await response.json();

  assert.deepEqual(body.summary.incidents, {
    total: 3,
    byStatus: { Open: 1, Investigating: 1, Resolved: 1 },
    bySeverity: { Low: 1, Medium: 0, High: 1, Critical: 1 },
  });
  assert.deepEqual(body.summary.services, {
    total: 2,
    byStatus: { Operational: 1, Degraded: 1, Maintenance: 0 },
  });
  assert.equal(body.recentIncidents.length, 3);
  assert.equal(body.recentIncidents[0].title, "Assigned critical");
  assert.deepEqual(Object.keys(body.recentIncidents[0].service), ["_id", "name"]);
  assert.equal(JSON.stringify(body).includes("passwordHash"), false);
  assert.deepEqual(IncidentModel.pipelines[0][0].$match, {});
  assert.equal(ServiceModel.pipelines.length, 1);
});

test("Engineer dashboard metrics and recent incidents are scoped to created or assigned incidents", async (t) => {
  const { request, IncidentModel } = await startServer(t);
  const response = await request({ as: "engineer" });
  assert.equal(response.status, 200);
  const body = await response.json();

  assert.deepEqual(body.summary.incidents, {
    total: 2,
    byStatus: { Open: 1, Investigating: 1, Resolved: 0 },
    bySeverity: { Low: 1, Medium: 0, High: 0, Critical: 1 },
  });
  assert.deepEqual(body.recentIncidents.map((incident) => incident.title), [
    "Assigned critical",
    "Owned open",
  ]);
  assert.deepEqual(IncidentModel.pipelines[0][0].$match, {
    $or: [
      { createdBy: ids.engineer },
      { assignedEngineer: ids.engineer },
    ],
  });
});

test("dashboard aggregation bounds recent incidents and performs service lookup in MongoDB", async (t) => {
  const { request, IncidentModel } = await startServer(t);
  await request({ as: "admin" });
  const pipeline = IncidentModel.pipelines[0];
  assert.deepEqual(pipeline[1].$facet.recent.slice(0, 3), [
    { $sort: { createdAt: -1, _id: -1 } },
    { $limit: 5 },
    {
      $lookup: {
        from: "services",
        localField: "service",
        foreignField: "_id",
        as: "service",
      },
    },
  ]);
  assert.deepEqual(IncidentModel.pipelines[0][0], { $match: {} });
});

test("dashboard returns stable empty counts when there are no incidents or services", async (t) => {
  const { request, IncidentModel, ServiceModel } = await startServer(t);
  IncidentModel.aggregate = async () => [{
    totals: [],
    byStatus: [],
    bySeverity: [],
    recent: [],
  }];
  ServiceModel.aggregate = async () => [{
    totals: [],
    byStatus: [],
  }];
  const body = await (await request({ as: "admin" })).json();
  assert.deepEqual(body.summary, {
    incidents: {
      total: 0,
      byStatus: { Open: 0, Investigating: 0, Resolved: 0 },
      bySeverity: { Low: 0, Medium: 0, High: 0, Critical: 0 },
    },
    services: {
      total: 0,
      byStatus: { Operational: 0, Degraded: 0, Maintenance: 0 },
    },
  });
  assert.deepEqual(body.recentIncidents, []);
});
