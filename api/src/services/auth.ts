import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { db } from "../db";
import { HttpError, isUniqueViolation } from "../errors";

const derive = promisify(scrypt);
export const sessionDuration = 7 * 24 * 60 * 60 * 1000;
const publicMember = { id: true, name: true, email: true } as const;

export async function register(name: string, email: string, password: string) {
  const salt = randomBytes(16).toString("hex");
  const key = await derive(password, salt, 64) as Buffer;
  try {
    return await db.member.create({
      data: { name, email, passwordHash: `${salt}:${key.toString("hex")}` },
      select: publicMember,
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new HttpError(409, "Este e-mail já está cadastrado.");
    throw error;
  }
}

//chamada pelo controler de login
export async function authenticate(email: string, password: string) {
  const member = await db.member.findUnique({ where: { email } });
  const [salt, stored] = member?.passwordHash.split(":") ?? ["0".repeat(32), "0".repeat(128)];
  const key = await derive(password, salt, 64) as Buffer;
  if (!timingSafeEqual(key, Buffer.from(stored, "hex")) || !member) {
    throw new HttpError(401, "E-mail ou senha inválidos.");
  }
  return { id: member.id, name: member.name, email: member.email };
}

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function openSession(memberId: string) {
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  await db.$transaction([
    db.session.deleteMany({ where: { expiresAt: { lte: now } } }),
    db.session.create({
      data: { memberId, tokenHash: hashToken(token), expiresAt: new Date(now.getTime() + sessionDuration) },
    }),
  ]);
  return token;
}

export async function getSessionMember(token: unknown) {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const session = await db.session.findUnique({
    where: { tokenHash: hashToken(token), expiresAt: { gt: new Date() } },
    select: { member: { select: publicMember } },
  });
  return session?.member ?? null;
}

export async function closeSession(token: unknown) {
  if (typeof token === "string") await db.session.deleteMany({ where: { tokenHash: hashToken(token) } });
}