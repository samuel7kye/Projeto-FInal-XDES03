import { z } from "zod";
import type { CarClass } from "@prisma/client";
import { HttpError } from "../errors";

const base = process.env.FLEET_CATALOG_URL ?? "https://fleetcatalog.disturbingbyte.pt";
const cache = new Map<string, { expires: number; result: Promise<unknown> }>();
const item = z.object({ id: z.string().uuid(), name: z.string().min(1) });
const modelItem = item.extend({ makeId: z.string().uuid() });
const variant = item.extend({
  yearFrom: z.number().int().nullish(),
  yearTo: z.number().int().nullish(),
  bodyType: z.string().nullish(),
});
const bodyClasses = new Map<string, CarClass>([
  ["suv", "SUV"],
  ["sedan", "SEDAN"],
  ["hatchback", "HATCH"],
]);
const variantDetails = variant.extend({
  engineCode: z.string().nullish(), engineDisplacementCc: z.number().nullish(),
  powerBhp: z.number().nullish(), fuelEconomyCombinedL100: z.number().nullish(),
  driveType: z.string().nullish(), bodyType: z.string().nullish(),
  lengthMm: z.number().nullish(), widthMm: z.number().nullish(),
  heightMm: z.number().nullish(), wheelbaseMm: z.number().nullish(),
});

async function lookup<T>(path: string, schema: z.ZodType<T>): Promise<T> {
  const existing = cache.get(path);
  if (existing && existing.expires > Date.now()) return schema.parse(await existing.result);
  cache.delete(path);
  if (cache.size >= 512) cache.delete(cache.keys().next().value!);
  const result = (async () => {
    try {
      const response = await fetch(new URL(path, base), { signal: AbortSignal.timeout(8000), redirect: "error" });
      if (response.status === 404) throw new HttpError(404, "Item não encontrado no catálogo.");
      if (response.status === 429) throw new HttpError(503, "Limite de consultas da FleetByte atingido. Tente novamente em instantes.");
      if (!response.ok) throw new Error("Resposta inválida da FleetByte.");
      return schema.parse(await response.json());
    } catch (error) {
      cache.delete(path);
      if (error instanceof HttpError) throw error;
      throw new HttpError(502, "Catálogo FleetByte indisponível. Tente novamente em instantes.");
    }
  })();
  cache.set(path, { expires: Date.now() + 15 * 60 * 1000, result });
  return result;
}

async function list<T>(path: string, schema: z.ZodType<T>, query: Record<string, string> = {}, firstPageOnly = false) {
  const shape = z.object({ items: z.array(schema), total: z.number().int().nonnegative() });
  const pageSize = firstPageOnly ? 12 : 100;
  const entries: T[] = [];
  for (let page = 1; ; page++) {
    const params = new URLSearchParams({ ...query, page: String(page), pageSize: String(pageSize) });
    const result = await lookup(`${path}?${params}`, shape);
    entries.push(...result.items);
    if (firstPageOnly || entries.length >= result.total || result.items.length < pageSize) return entries;
  }
}

export async function searchMakes(search: string) {
  const items = await list("/v1/makes", item, { search: search.toLowerCase() }, true);
  for (const make of items) {
    if (cache.size >= 512) cache.delete(cache.keys().next().value!);
    cache.set(`/v1/makes/${make.id}`, { expires: Date.now() + 15 * 60 * 1000, result: Promise.resolve(make) });
  }
  return { items };
}

export async function searchModels(makeId: string) {
  const items = await list(`/v1/makes/${makeId}/models`, modelItem);
  return { items: items.sort((a, b) => a.name.localeCompare(b.name)) };
}

function normalize(name: string) {
  return name.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

async function findModel(makeName: string, modelName: string) {
  // Cars saved under a different catalog keep their names and remain editable.
  const makes = await list("/v1/makes", item, { search: makeName });
  const make = makes.find(row => normalize(row.name) === normalize(makeName));
  if (!make) return null;
  const models = await list(`/v1/makes/${make.id}/models`, modelItem, { search: modelName });
  const model = models.find(row => normalize(row.name) === normalize(modelName));
  return model ? { makeId: make.id, make: make.name, modelId: model.id, model: model.name } : null;
}

function yearRange(row: z.infer<typeof variant>): [number, number] | null {
  const start = row.yearFrom ?? row.yearTo;
  const end = row.yearTo ?? row.yearFrom;
  if (start == null || end == null || end < start) return null;
  return [Math.max(1886, start), Math.min(new Date().getFullYear() + 1, end)];
}

async function variants(id: string) {
  const rows = await list(`/v1/models/${id}/variants`, variant);
  return rows;
}

export async function catalogYears(modelId?: string, make?: string, model?: string) {
  const id = modelId ?? (make && model ? (await findModel(make, model))?.modelId : undefined);
  const classesByYear = new Map<number, Set<CarClass | undefined>>();
  if (!id) return { years: [], classByYear: {} };
  for (const row of await variants(id)) {
    const range = yearRange(row);
    if (!range) continue;
    const vehicleClass = bodyClasses.get(row.bodyType?.toLowerCase() ?? "");
    for (let year = range[0]; year <= range[1]; year++) {
      let options = classesByYear.get(year);
      if (!options) classesByYear.set(year, options = new Set());
      options.add(vehicleClass);
    }
  }
  const classByYear = Object.fromEntries([...classesByYear]
    .filter(([, options]) => options.size === 1 && !options.has(undefined))
    .map(([year, options]) => [year, [...options][0]]));
  return { years: [...classesByYear.keys()].sort((a, b) => b - a), classByYear };
}

export async function resolveCar(makeId: string, modelId: string, year: number) {
  const [make, models, result] = await Promise.all([
    lookup(`/v1/makes/${makeId}`, item),
    searchModels(makeId),
    catalogYears(modelId),
  ]);
  const model = models.items.find(item => item.id === modelId && item.makeId === make.id);
  if (!model || !result.years.includes(year)) {
    throw new HttpError(422, "Esse modelo e ano não constam no catálogo para a marca selecionada.");
  }
  return { makeId: make.id, make: make.name, modelId: model.id, model: model.name };
}

export async function resolveSavedCar(make: string, model: string, year: number) {
  const entry = await findModel(make, model);
  if (!entry || !(await catalogYears(entry.modelId)).years.includes(year)) {
    throw new HttpError(422, "Ano não confirmado para este veículo na FleetByte.");
  }
  return entry;
}

export async function vehicleSpecs(make: string, model: string, year: number) {
  const entry = await findModel(make, model);
  if (!entry) return { items: [], total: 0 };
  const matches = (await variants(entry.modelId)).filter(row => {
    const range = yearRange(row);
    return range && year >= range[0] && year <= range[1];
  });
  const items = await Promise.all(matches.slice(0, 4).map(async row => {
    const spec = await lookup(`/v1/variants/${row.id}`, variantDetails);
    return {
      name: spec.name,
      fields: {
        "Motor": spec.engineCode ?? null,
        "Cilindrada": spec.engineDisplacementCc == null ? null : `${spec.engineDisplacementCc} cm³`,
        "Consumo combinado": spec.fuelEconomyCombinedL100 == null ? null : `${spec.fuelEconomyCombinedL100} L/100 km`,
        "Potência": spec.powerBhp == null ? null : `${spec.powerBhp} bhp`,
        "Tração": spec.driveType ?? null,
        "Carroceria": spec.bodyType ?? null,
        "Comprimento": spec.lengthMm == null ? null : `${spec.lengthMm} mm`,
        "Largura": spec.widthMm == null ? null : `${spec.widthMm} mm`,
        "Altura": spec.heightMm == null ? null : `${spec.heightMm} mm`,
        "Entre-eixos": spec.wheelbaseMm == null ? null : `${spec.wheelbaseMm} mm`,
      },
    };
  }));
  return { items, total: matches.length };
}
