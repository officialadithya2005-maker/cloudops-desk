import mongoose from "mongoose";
import { Incident } from "../models/Incident.js";
import { Service } from "../models/Service.js";
import { HttpError } from "../utils/httpError.js";

const STATUSES = new Set(["Operational", "Degraded", "Maintenance"]);
const MAX_LIMIT = 100;
const MAX_SEARCH_LENGTH = 100;
const MAX_SKIP = 2147483647;

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validateId(value) {
  if (typeof value !== "string" || !mongoose.isObjectIdOrHexString(value)) {
    throw new HttpError(400, "id must be a valid ID.");
  }
  return value;
}

function validateBody(body, allowedFields) {
  if (!isPlainObject(body)) throw new HttpError(400, "A JSON object is required.");
  if (Object.keys(body).length === 0) throw new HttpError(400, "Request body must not be empty.");
  if (Object.keys(body).some((field) => !allowedFields.has(field))) {
    throw new HttpError(400, "Request contains unsupported fields.");
  }
}

function validateName(value) {
  if (typeof value !== "string") throw new HttpError(400, "name must be a string.");
  const name = value.trim();
  if (name.length < 2 || name.length > 120) {
    throw new HttpError(400, "name must be between 2 and 120 characters.");
  }
  return name;
}

function validateDescription(value) {
  if (typeof value !== "string") throw new HttpError(400, "description must be a string.");
  const description = value.trim();
  if (description.length > 1000) throw new HttpError(400, "description must not exceed 1000 characters.");
  return description;
}

function validateStatus(value) {
  if (!STATUSES.has(value)) throw new HttpError(400, "status is invalid.");
  return value;
}

function validateListQuery(query) {
  const allowedFields = new Set(["q", "status", "page", "limit"]);
  if (!isPlainObject(query) || Object.keys(query).some((field) => !allowedFields.has(field))) {
    throw new HttpError(400, "Query contains unsupported parameters.");
  }

  const filter = {};
  if (query.status !== undefined) filter.status = validateStatus(query.status);
  if (query.q !== undefined) {
    if (typeof query.q !== "string" || !query.q.trim() || query.q.trim().length > MAX_SEARCH_LENGTH) {
      throw new HttpError(400, `q must be between 1 and ${MAX_SEARCH_LENGTH} characters.`);
    }
    const escaped = query.q.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.name = { $regex: escaped, $options: "i" };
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
  if (!Number.isSafeInteger(skip) || skip > MAX_SKIP) throw new HttpError(400, "page is too large.");

  return { filter, page, limit, skip };
}

function serializeService(service) {
  return typeof service.toJSON === "function" ? service.toJSON() : service;
}

function throwOnDuplicateName(error) {
  if (error?.code === 11000) throw new HttpError(409, "A service with this name already exists.");
  throw error;
}

export function createServiceController({
  ServiceModel = Service,
  IncidentModel = Incident,
} = {}) {
  return {
    async create(req, res) {
      validateBody(req.body, new Set(["name", "description", "status"]));
      const fields = { name: validateName(req.body.name) };
      if (req.body.description !== undefined) fields.description = validateDescription(req.body.description);
      if (req.body.status !== undefined) fields.status = validateStatus(req.body.status);
      try {
        const service = await ServiceModel.create(fields);
        return res.status(201).json({ service: serializeService(service) });
      } catch (error) {
        return throwOnDuplicateName(error);
      }
    },

    async list(req, res) {
      const { filter, page, limit, skip } = validateListQuery(req.query);
      const [services, totalItems] = await Promise.all([
        ServiceModel.find(filter).sort({ name: 1, _id: 1 }).skip(skip).limit(limit),
        ServiceModel.countDocuments(filter),
      ]);
      return res.status(200).json({
        services: services.map(serializeService),
        pagination: {
          page,
          limit,
          totalItems,
          totalPages: Math.ceil(totalItems / limit),
        },
      });
    },

    async get(req, res) {
      const id = validateId(req.params.id);
      const service = await ServiceModel.findById(id);
      if (!service) throw new HttpError(404, "Service not found.");
      return res.status(200).json({ service: serializeService(service) });
    },

    async update(req, res) {
      const id = validateId(req.params.id);
      validateBody(req.body, new Set(["name", "description", "status"]));
      const service = await ServiceModel.findById(id);
      if (!service) throw new HttpError(404, "Service not found.");

      if (req.body.name !== undefined) service.name = validateName(req.body.name);
      if (req.body.description !== undefined) service.description = validateDescription(req.body.description);
      if (req.body.status !== undefined) service.status = validateStatus(req.body.status);
      try {
        await service.save();
      } catch (error) {
        return throwOnDuplicateName(error);
      }
      return res.status(200).json({ service: serializeService(service) });
    },

    async remove(req, res) {
      const id = validateId(req.params.id);
      const service = await ServiceModel.findById(id);
      if (!service) throw new HttpError(404, "Service not found.");

      const referenceCount = await IncidentModel.countDocuments({ service: id });
      if (referenceCount > 0) {
        throw new HttpError(409, "Service cannot be deleted while incidents reference it.");
      }

      await ServiceModel.findByIdAndDelete(id);
      return res.status(204).end();
    },
  };
}
