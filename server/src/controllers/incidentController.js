import mongoose from "mongoose";
import { Incident } from "../models/Incident.js";
import { Service } from "../models/Service.js";
import { User } from "../models/User.js";
import { HttpError } from "../utils/httpError.js";

const SEVERITIES = new Set(["Low", "Medium", "High", "Critical"]);
const STATUSES = new Set(["Open", "Investigating", "Resolved"]);
const MAX_LIMIT = 100;
const MAX_SEARCH_LENGTH = 100;
const MAX_SKIP = 2147483647;

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validateObjectId(value, field) {
  if (typeof value !== "string" || !mongoose.isObjectIdOrHexString(value)) {
    throw new HttpError(400, `${field} must be a valid ID.`);
  }
  return value;
}

function validateText(value, field, { min = 1, max }) {
  if (typeof value !== "string") throw new HttpError(400, `${field} must be a string.`);
  const normalized = value.trim();
  if (normalized.length < min || normalized.length > max) {
    throw new HttpError(400, `${field} must be between ${min} and ${max} characters.`);
  }
  return normalized;
}

function validateEnum(value, allowed, field) {
  if (!allowed.has(value)) throw new HttpError(400, `${field} is invalid.`);
  return value;
}

function validateBody(body, allowedFields) {
  if (!isPlainObject(body)) throw new HttpError(400, "A JSON object is required.");
  if (Object.keys(body).some((field) => !allowedFields.has(field))) {
    throw new HttpError(400, "Request contains unsupported fields.");
  }
  if (Object.keys(body).length === 0) throw new HttpError(400, "Request body must not be empty.");
}

function getUserId(user) {
  return String(user._id ?? user.id);
}

function getListOptions(query) {
  const allowedFields = new Set(["severity", "status", "service", "q", "page", "limit"]);
  if (!isPlainObject(query) || Object.keys(query).some((field) => !allowedFields.has(field))) {
    throw new HttpError(400, "Query contains unsupported parameters.");
  }

  const filter = {};
  if (query.severity !== undefined) filter.severity = validateEnum(query.severity, SEVERITIES, "severity");
  if (query.status !== undefined) filter.status = validateEnum(query.status, STATUSES, "status");
  if (query.service !== undefined) {
    filter.service = validateObjectId(query.service, "service");
  }
  if (query.q !== undefined) {
    const search = validateText(query.q, "q", { max: MAX_SEARCH_LENGTH });
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [
      { title: { $regex: escaped, $options: "i" } },
      { description: { $regex: escaped, $options: "i" } },
    ];
  }

  const parseInteger = (value, field, fallback) => {
    if (value === undefined) return fallback;
    if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) {
      throw new HttpError(400, `${field} must be a positive integer.`);
    }
    const number = Number(value);
    if (!Number.isSafeInteger(number)) throw new HttpError(400, `${field} is too large.`);
    return number;
  };

  const page = parseInteger(query.page, "page", 1);
  const limit = parseInteger(query.limit, "limit", 20);
  if (limit > MAX_LIMIT) throw new HttpError(400, `limit must not exceed ${MAX_LIMIT}.`);
  const skip = (page - 1) * limit;
  if (!Number.isSafeInteger(skip) || skip > MAX_SKIP) {
    throw new HttpError(400, "page is too large.");
  }
  return { filter, page, limit, skip };
}

async function ensureServiceExists(ServiceModel, serviceId) {
  const service = await ServiceModel.findById(serviceId);
  if (!service) throw new HttpError(400, "Service does not exist.");
}

async function ensureEngineerExists(UserModel, engineerId) {
  if (engineerId === null) return null;
  const user = await UserModel.findById(engineerId);
  if (!user || user.role !== "Engineer") {
    throw new HttpError(400, "Assigned user must be an existing Engineer.");
  }
  return engineerId;
}

function canAccessIncident(user, incident) {
  const userId = getUserId(user);
  return String(incident.createdBy?._id ?? incident.createdBy) === userId
    || String(incident.assignedEngineer?._id ?? incident.assignedEngineer) === userId;
}

function serializeIncident(incident) {
  return typeof incident.toJSON === "function" ? incident.toJSON() : incident;
}

export function createIncidentController({
  IncidentModel = Incident,
  ServiceModel = Service,
  UserModel = User,
} = {}) {
  return {
    async create(req, res) {
      const isAdmin = req.user.role === "Admin";
      const allowedFields = new Set(["title", "description", "severity", "service"]);
      if (isAdmin) allowedFields.add("assignedEngineer");
      validateBody(req.body, allowedFields);

      const title = validateText(req.body.title, "title", { min: 3, max: 200 });
      const description = validateText(req.body.description, "description", { max: 10000 });
      const severity = validateEnum(req.body.severity, SEVERITIES, "severity");
      const service = validateObjectId(req.body.service, "service");
      await ensureServiceExists(ServiceModel, service);
      const assignedEngineer = isAdmin && req.body.assignedEngineer !== undefined
        ? await ensureEngineerExists(UserModel, req.body.assignedEngineer)
        : null;

      const incident = await IncidentModel.create({
        title,
        description,
        severity,
        service,
        createdBy: getUserId(req.user),
        assignedEngineer,
      });
      return res.status(201).json({ incident: serializeIncident(incident) });
    },

    async list(req, res) {
      const { filter, page, limit, skip } = getListOptions(req.query);
      if (req.user.role !== "Admin") {
        filter.$and = [
          ...(filter.$and ?? []),
          { $or: [{ createdBy: getUserId(req.user) }, { assignedEngineer: getUserId(req.user) }] },
        ];
      }

      const [incidents, totalItems] = await Promise.all([
        IncidentModel.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit),
        IncidentModel.countDocuments(filter),
      ]);
      return res.status(200).json({
        incidents: incidents.map(serializeIncident),
        pagination: {
          page,
          limit,
          totalItems,
          totalPages: Math.ceil(totalItems / limit),
        },
      });
    },

    async get(req, res) {
      const id = validateObjectId(req.params.id, "id");
      const incident = await IncidentModel.findById(id);
      if (!incident) throw new HttpError(404, "Incident not found.");
      if (req.user.role !== "Admin" && !canAccessIncident(req.user, incident)) {
        throw new HttpError(404, "Incident not found.");
      }
      return res.status(200).json({ incident: serializeIncident(incident) });
    },

    async update(req, res) {
      const id = validateObjectId(req.params.id, "id");
      const isAdmin = req.user.role === "Admin";
      const allowedFields = isAdmin
        ? new Set(["title", "description", "severity", "status", "service", "assignedEngineer"])
        : new Set(["status", "description"]);
      validateBody(req.body, allowedFields);

      const incident = await IncidentModel.findById(id);
      if (!incident) throw new HttpError(404, "Incident not found.");
      if (!isAdmin && !canAccessIncident(req.user, incident)) {
        throw new HttpError(404, "Incident not found.");
      }

      const update = {};
      if (req.body.title !== undefined) update.title = validateText(req.body.title, "title", { min: 3, max: 200 });
      if (req.body.description !== undefined) {
        update.description = validateText(req.body.description, "description", { max: 10000 });
      }
      if (req.body.severity !== undefined) update.severity = validateEnum(req.body.severity, SEVERITIES, "severity");
      if (req.body.status !== undefined) update.status = validateEnum(req.body.status, STATUSES, "status");
      if (req.body.service !== undefined) {
        update.service = validateObjectId(req.body.service, "service");
        await ensureServiceExists(ServiceModel, update.service);
      }
      if (req.body.assignedEngineer !== undefined) {
        update.assignedEngineer = await ensureEngineerExists(UserModel, req.body.assignedEngineer);
      }

      Object.assign(incident, update);
      await incident.save();
      return res.status(200).json({ incident: serializeIncident(incident) });
    },

    async remove(req, res) {
      const id = validateObjectId(req.params.id, "id");
      if (req.user.role !== "Admin") {
        throw new HttpError(403, "You are not authorized to delete incidents.");
      }
      const incident = await IncidentModel.findByIdAndDelete(id);
      if (!incident) throw new HttpError(404, "Incident not found.");
      return res.status(204).end();
    },
  };
}
