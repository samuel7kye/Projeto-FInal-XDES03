export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

//
export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...options,
    headers: { "Content-Type": "application/json" },
  });
  if (response.status === 204) return undefined as T;

  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(response.status, body?.error ?? "Não foi possível acessar a garagem.");
  }
  return body as T;
}

export function message(error: unknown) {
  return error instanceof ApiError ? error.message : "Falha de conexão. Tente novamente.";
}

export const classes = {
  SUV: "SUV",
  SEDAN: "Sedan",
  HATCH: "Hatch",
  ESPORTIVO: "Esportivo",
} as const;

export type CarClass = keyof typeof classes;
export type Member = { id: string; name: string; email: string };
export type Car = {
  id: string;
  make: string;
  model: string;
  year: number;
  color: string | null;
  carClass: CarClass;
  owner: { name: string };
  own: boolean;
  myLoanId: string | null;
  reason: string | null;
  plate: string | null;
};
