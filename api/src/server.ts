import "dotenv/config";
import express, { type ErrorRequestHandler } from "express";
import cookieParser from "cookie-parser";
import { ZodError } from "zod";
import * as auth from "./controllers/auth";
import * as garage from "./controllers/garage";
import { HttpError } from "./errors";

const app = express();
const port = Number(process.env.PORT ?? 4000);
const webOrigin = new URL(process.env.WEB_ORIGIN ?? "http://localhost:3000").origin;

app.disable("x-powered-by");
app.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
app.use((req, _res, next) => {
  const origin = req.get("origin");
  if (req.method !== "GET" && origin && origin !== webOrigin) {
    return next(new HttpError(403, "Origem da solicitação inválida."));
  }
  next();
});
app.use(express.json({ limit: "16kb" }));
app.use(cookieParser());

app.get("/health", (_req, res) => { res.json({ ok: true }); });
app.post("/auth/register", auth.signup);
app.post("/auth/login", auth.login);
app.post("/auth/logout", auth.logout);
app.get("/auth/me", auth.requireMember, (_req, res) => { res.json(res.locals.member); });

app.get("/catalog", auth.requireMember, garage.catalog);
app.get("/catalog/models", auth.requireMember, garage.models);
app.get("/catalog/years", auth.requireMember, garage.years);
app.get("/catalog/specs", auth.requireMember, garage.specs);
app.get("/cars", auth.requireMember, garage.list);
app.post("/cars", auth.requireMember, garage.create);
app.patch("/cars/:id", auth.requireMember, garage.update);
app.delete("/cars/:id", auth.requireMember, garage.remove);
app.post("/cars/:id/loans", auth.requireMember, garage.borrow);
app.patch("/loans/:id/return", auth.requireMember, garage.giveBack);

app.use((_req, res) => { res.status(404).json({ error: "Rota não encontrada." }); });

const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.message });
  } else if (error instanceof ZodError) {
    const issue = error.issues[0];
    res.status(400).json({ error: issue.message, field: issue.path.join(".") });
  } else if (error.type === "entity.parse.failed" || error.type === "entity.too.large") {
    res.status(error.status).json({ error: "Corpo da solicitação inválido ou muito grande." });
  } else {
    console.error(error);
    res.status(500).json({ error: "Ocorreu um erro inesperado." });
  }
};

app.use(handleError);
app.listen(port, "127.0.0.1", () => console.log(`API ativa em http://127.0.0.1:${port}`));
