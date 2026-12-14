import type { Request, Response } from "express";
import { CarClass } from "@prisma/client";
import { z } from "zod";
import * as garage from "../services/garage";
import { catalogYears, searchMakes, searchModels, vehicleSpecs } from "../services/catalog";

const catalogName = z.string().trim().min(1).max(120);
const year = z.number().int().min(1886).max(new Date().getFullYear() + 1);
const color = z.string().trim().min(1).max(40);
const vehicleQuery = z.object({
  make: catalogName, model: catalogName, year: z.coerce.number().pipe(year),
});

const carInput = z.object({
  makeId: z.string().uuid(),
  modelId: z.string().uuid(),
  plate: z.string().trim().toUpperCase().transform(value => value.replace(/[- ]/g, "")).pipe(z.string().regex(
    /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/, "Informe uma placa brasileira válida.",
  )),
  year,
  color,
  carClass: z.enum(CarClass),
});

export async function catalog(req: Request, res: Response) {
  const search = z.string().trim().min(2).max(80).parse(req.query.search);
  res.json(await searchMakes(search));
}

export async function models(req: Request, res: Response) {
  const makeId = z.string().uuid().parse(req.query.makeId);
  res.json(await searchModels(makeId));
}

export async function years(req: Request, res: Response) {
  const query = z.union([
    z.object({ modelId: z.string().uuid() }),
    z.object({ make: catalogName, model: catalogName }),
  ]).parse(req.query);
  const result = "modelId" in query
    ? await catalogYears(query.modelId)
    : await catalogYears(undefined, query.make, query.model);
  res.json({ items: result.years, classByYear: result.classByYear });
}

export async function specs(req: Request, res: Response) {
  const input = vehicleQuery.parse(req.query);
  res.json(await vehicleSpecs(input.make, input.model, input.year));
}

export async function list(_req: Request, res: Response) {
  res.json(await garage.listCars(res.locals.member.id));
}

export async function create(req: Request, res: Response) {
  const input = carInput.parse(req.body);
  res.status(201).json(await garage.addCar(res.locals.member.id, input));
}

export async function update(req: Request, res: Response) {
  const input = z.object({ year, color: color.nullable() }).parse(req.body);
  await garage.editCar(z.string().parse(req.params.id), res.locals.member.id, input);
  res.sendStatus(204);
}

export async function remove(req: Request, res: Response) {
  await garage.removeCar(z.string().parse(req.params.id), res.locals.member.id);
  res.sendStatus(204);
}

export async function borrow(req: Request, res: Response) {
  res.status(201).json(await garage.borrow(z.string().parse(req.params.id), res.locals.member.id));
}

export async function giveBack(req: Request, res: Response) {
  await garage.giveBack(z.string().parse(req.params.id), res.locals.member.id);
  res.sendStatus(204);
}
