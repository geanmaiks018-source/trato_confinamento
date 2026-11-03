import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { ENV } from "./env";

export const LOCAL_COOKIE_NAME = "tratocontrole_local_session";
const HASH_PREFIX = "scrypt";

function secretKey() {
  if (!ENV.cookieSecret) throw new Error("MANUS_JWT_SECRET is unavailable");
  return new TextEncoder().encode(ENV.cookieSecret);
}

export function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `${HASH_PREFIX}$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string) {
  const [prefix, salt, expected] = storedHash.split("$");
  if (prefix !== HASH_PREFIX || !salt || !expected) return false;
  const actual = scryptSync(password, salt, 64);
  const expectedBuffer = Buffer.from(expected, "hex");
  return actual.length === expectedBuffer.length && timingSafeEqual(actual, expectedBuffer);
}

export async function createLocalSession(userId: number) {
  return new SignJWT({ localUserId: userId, appId: ENV.appId, kind: "local" })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(secretKey());
}

export async function verifyLocalSession(token: string) {
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
    if (payload.appId !== ENV.appId || payload.kind !== "local" || typeof payload.localUserId !== "number") return null;
    return payload.localUserId;
  } catch {
    return null;
  }
}
