import type { Request, Response, NextFunction, CookieOptions } from "express";
import { z } from "zod";
import * as auth from "../services/auth";
import { HttpError } from "../errors";

const cookieName = "garage_session";
const cookieOptions: CookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.WEB_ORIGIN?.startsWith("https://") ?? false,
  path: "/",
};

const credentials = z.object({
  email: z.string().trim().toLowerCase().max(254).email("Informe um e-mail válido."),
  password: z.string().min(8, "A senha precisa ter pelo menos 8 caracteres.").max(128),
});
const signupInput = credentials.extend({ name: z.string().trim().min(2).max(80) });

async function sendSession(req: Request, res: Response, member: { id: string }, status: number) {
  await auth.closeSession(req.cookies[cookieName]);
  const token = await auth.openSession(member.id);
  res.cookie(cookieName, token, { ...cookieOptions, maxAge: auth.sessionDuration }).status(status).json(member);
}

export async function signup(req: Request, res: Response) {
  const { name, email, password } = signupInput.parse(req.body);
  await sendSession(req, res, await auth.register(name, email, password), 201);
}

//Valida os campos e chama authenticate no service
export async function login(req: Request, res: Response) {
  const { email, password } = credentials.parse(req.body);
  await sendSession(req, res, await auth.authenticate(email, password), 200);
}

export async function logout(req: Request, res: Response) {
  await auth.closeSession(req.cookies[cookieName]);
  res.clearCookie(cookieName, cookieOptions).sendStatus(204);
}

export async function requireMember(req: Request, res: Response, next: NextFunction) {
  const member = await auth.getSessionMember(req.cookies[cookieName]);
  if (!member) throw new HttpError(401, "Entre na sua conta para continuar.");
  res.locals.member = member;
  next();
}
