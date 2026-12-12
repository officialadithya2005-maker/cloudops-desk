import { HttpError } from "../utils/httpError.js";

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  const statusCode = Number.isInteger(error.statusCode) && error.statusCode >= 400 && error.statusCode <= 599
    ? error.statusCode
    : Number.isInteger(error.status) && error.status >= 400 && error.status <= 599
      ? error.status
      : 500;
  const message = statusCode === 404
    ? "Not found"
    : error instanceof HttpError
      ? error.publicMessage
    : statusCode >= 500
      ? "Internal server error"
      : "Request failed";

  if (statusCode >= 500) console.error(`Request failed with status ${statusCode}.`);
  res.status(statusCode).json({ error: { message } });
}
