import { Incident } from "../models/Incident.js";
import { Service } from "../models/Service.js";

const INCIDENT_STATUSES = ["Open", "Investigating", "Resolved"];
const INCIDENT_SEVERITIES = ["Low", "Medium", "High", "Critical"];
const SERVICE_STATUSES = ["Operational", "Degraded", "Maintenance"];

function initializeCounts(values) {
  return Object.fromEntries(values.map((value) => [value, 0]));
}

function countsByKey(records, key, values) {
  const counts = initializeCounts(values);
  for (const record of records) {
    if (Object.hasOwn(counts, record._id)) counts[record._id] = record.count;
  }
  return counts;
}

function getIncidentMatch(user) {
  if (user.role === "Admin") return {};
  const userId = user._id ?? user.id;
  return {
    $or: [
      { createdBy: userId },
      { assignedEngineer: userId },
    ],
  };
}

export function createDashboardController({
  IncidentModel = Incident,
  ServiceModel = Service,
} = {}) {
  return {
    async summary(req, res) {
      const incidentMatch = getIncidentMatch(req.user);
      const [incidentResults, serviceResults] = await Promise.all([
        IncidentModel.aggregate([
          { $match: incidentMatch },
          {
            $facet: {
              totals: [{ $count: "total" }],
              byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
              bySeverity: [{ $group: { _id: "$severity", count: { $sum: 1 } } }],
              recent: [
                { $sort: { createdAt: -1, _id: -1 } },
                { $limit: 5 },
                {
                  $lookup: {
                    from: ServiceModel.collection.name,
                    localField: "service",
                    foreignField: "_id",
                    as: "service",
                  },
                },
                { $unwind: { path: "$service", preserveNullAndEmptyArrays: true } },
                {
                  $project: {
                    _id: 1,
                    title: 1,
                    severity: 1,
                    status: 1,
                    service: { _id: "$service._id", name: "$service.name" },
                    createdAt: 1,
                    updatedAt: 1,
                  },
                },
              ],
            },
          },
        ]),
        ServiceModel.aggregate([
          {
            $facet: {
              totals: [{ $count: "total" }],
              byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
            },
          },
        ]),
      ]);

      const incident = incidentResults[0] ?? {};
      const service = serviceResults[0] ?? {};
      return res.status(200).json({
        summary: {
          incidents: {
            total: incident.totals?.[0]?.total ?? 0,
            byStatus: countsByKey(incident.byStatus ?? [], "_id", INCIDENT_STATUSES),
            bySeverity: countsByKey(incident.bySeverity ?? [], "_id", INCIDENT_SEVERITIES),
          },
          services: {
            total: service.totals?.[0]?.total ?? 0,
            byStatus: countsByKey(service.byStatus ?? [], "_id", SERVICE_STATUSES),
          },
        },
        recentIncidents: incident.recent ?? [],
      });
    },
  };
}
