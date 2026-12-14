import { CarClass } from "@prisma/client";
import { db } from "../db";
import { HttpError, isUniqueViolation } from "../errors";
import { resolveCar, resolveSavedCar } from "./catalog";

function accessReason(classes: CarClass[], target: CarClass) {
  if (classes.length === 0) return "Cadastre um carro para participar do compartilhamento.";
  if (target === "ESPORTIVO" && !classes.includes("ESPORTIVO")) {
    return "Disponível apenas para membros com um esportivo cadastrado.";
  }
  return null;
}

export async function listCars(memberId: string) {
  const cars = await db.car.findMany({
    where: { deletedAt: null },
    orderBy: { createdAt: "desc" },
    select: {
      id: true, make: true, model: true, year: true, color: true, carClass: true, plate: true, ownerId: true,
      owner: { select: { name: true } },
      loans: { where: { returnedAt: null }, select: { id: true, borrowerId: true }, take: 1 },
    },
  });
  const classes = cars.filter(car => car.ownerId === memberId).map(car => car.carClass);

  return cars.map(({ loans, plate, ownerId, ...car }) => {
    const own = ownerId === memberId;
    const activeLoan = loans[0];
    const myLoanId = activeLoan?.borrowerId === memberId ? activeLoan.id : null;
    const reason = activeLoan ? "Em uso" : own ? "Seu carro" : accessReason(classes, car.carClass);
    return { ...car, own, myLoanId, reason, plate: own || myLoanId ? plate : null };
  });
}

type CarInput = {
  plate: string; makeId: string; modelId: string;
  year: number; color: string; carClass: CarClass;
};

export async function addCar(ownerId: string, input: CarInput) {
  const model = await resolveCar(input.makeId, input.modelId, input.year);
  try {
    return await db.car.create({
      data: { ...input, ...model, activePlate: input.plate, ownerId },
      select: { id: true },
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new HttpError(409, "Esta placa já está cadastrada.");
    throw error;
  }
}

export async function editCar(id: string, ownerId: string, input: { year: number; color: string | null }) {
  const car = await db.car.findFirst({ where: { id, ownerId, deletedAt: null } });
  if (!car) throw new HttpError(404, "Carro ativo não encontrado para sua conta.");
  const model = input.year === car.year ? {} : await resolveSavedCar(car.make, car.model, input.year);
  const result = await db.car.updateMany({
    where: { id, ownerId, deletedAt: null, year: car.year },
    data: { ...input, ...model },
  });
  if (!result.count) throw new HttpError(409, "O carro foi alterado. Atualize a garagem e tente novamente.");
}

export async function removeCar(id: string, ownerId: string) {
  const result = await db.car.updateMany({
    where: { id, ownerId, deletedAt: null, loans: { none: { returnedAt: null } } },
    data: { deletedAt: new Date(), activePlate: null },
  });
  if (result.count) return;
  const car = await db.car.findFirst({ where: { id, ownerId, deletedAt: null }, select: { id: true } });
  if (!car) throw new HttpError(404, "Carro ativo não encontrado para sua conta.");
  throw new HttpError(409, "O carro precisa ser devolvido antes da exclusão.");
}

export async function borrow(carId: string, borrowerId: string) {
  try {
    return await db.$transaction(async transaction => {
      const car = await transaction.car.findUnique({ where: { id: carId, deletedAt: null } });
      if (!car) throw new HttpError(404, "Carro não encontrado.");
      if (car.ownerId === borrowerId) throw new HttpError(403, "Este carro já pertence a você.");
      const contribution = await transaction.car.findMany({
        where: { ownerId: borrowerId, deletedAt: null }, select: { carClass: true },
      });
      const reason = accessReason(contribution.map(item => item.carClass), car.carClass);
      if (reason) throw new HttpError(403, reason);
      return transaction.loan.create({
        data: { carId, activeCarId: carId, borrowerId },
        select: { id: true },
      });
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new HttpError(409, "Este carro já está em uso.");
    throw error;
  }
}

export async function giveBack(id: string, borrowerId: string) {
  const result = await db.loan.updateMany({
    where: { id, borrowerId, returnedAt: null },
    data: { returnedAt: new Date(), activeCarId: null },
  });
  if (result.count === 0) throw new HttpError(404, "Empréstimo ativo não encontrado para sua conta.");
}
