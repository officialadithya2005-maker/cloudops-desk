function getRequestOrigin(req) {
  const origin = req.get("origin");
  if (origin) {
    try {
      const parsed = new URL(origin);
      return parsed.origin === origin ? parsed.origin : null;
    } catch {
      return null;
    }
  }

  const referer = req.get("referer");
  if (!referer) return null;

  try {
    return new URL(referer).origin;
  } catch {
    return null;
  }
}

export function requireSameOrigin(allowedOrigin) {
  return (req, res, next) => {
    if (getRequestOrigin(req) !== allowedOrigin) {
      return res.status(403).json({ error: { message: "Request origin is not allowed." } });
    }
    return next();
  };
}
