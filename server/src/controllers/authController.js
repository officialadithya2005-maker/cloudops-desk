import { User } from "../models/User.js";
import { clearAuthCookie, setAuthCookie } from "../utils/authCookie.js";
import { signAuthToken } from "../utils/jwt.js";
import { HttpError } from "../utils/httpError.js";
import { hashPassword, verifyPassword } from "../utils/password.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_PASSWORD_BYTES = 72;

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validateCredentials(body, { registration = false } = {}) {
  if (!isPlainObject(body)) {
    throw new HttpError(400, "A JSON object is required.");
  }

  const allowedFields = registration
    ? new Set(["name", "email", "password"])
    : new Set(["email", "password"]);
  if (Object.keys(body).some((field) => !allowedFields.has(field))) {
    throw new HttpError(400, "Request contains unsupported fields.");
  }

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = body.password;
  if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
    throw new HttpError(400, "A valid email is required.");
  }
  if (
    typeof password !== "string" ||
    password.length < 8 ||
    Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES
  ) {
    throw new HttpError(400, "Password must be at least 8 characters and no more than 72 bytes.");
  }

  if (!registration) return { email, password };

  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (name.length < 2 || name.length > 100) {
    throw new HttpError(400, "Name must be between 2 and 100 characters.");
  }

  return { name, email, password };
}

export function createAuthController({
  config,
  UserModel = User,
  hash = hashPassword,
  compare = verifyPassword,
  signToken = signAuthToken,
  setCookie = setAuthCookie,
  clearCookie = clearAuthCookie,
} = {}) {
  return {
    async register(req, res) {
      const { name, email, password } = validateCredentials(req.body, { registration: true });

      const existing = await UserModel.findOne({ email });
      if (existing) throw new HttpError(409, "An account with this email already exists.");

      const passwordHash = await hash(password);
      let user;
      try {
        user = await UserModel.create({ name, email, passwordHash, role: "Engineer" });
      } catch (error) {
        if (error?.code === 11000) {
          throw new HttpError(409, "An account with this email already exists.");
        }
        throw error;
      }

      return res.status(201).json({ user: user.toSafeProfile() });
    },

    async login(req, res) {
      const { email, password } = validateCredentials(req.body);
      const user = await UserModel.findOne({ email }).select("+passwordHash");
      if (!user || !(await compare(password, user.passwordHash))) {
        throw new HttpError(401, "Invalid email or password.");
      }

      const token = signToken(user.id, {
        secret: config.jwtSecret,
        expiresInSeconds: config.jwtExpiresInSeconds,
      });
      setCookie(res, token, config);
      return res.status(200).json({ user: user.toSafeProfile() });
    },

    logout(req, res) {
      clearCookie(res, config);
      return res.status(200).json({ message: "Logged out." });
    },

    me(req, res) {
      return res.status(200).json({ user: req.user.toSafeProfile() });
    },
  };
}
