import "dotenv/config";
import { closeSync, openSync } from "node:fs";
import { resolve } from "node:path";

const connection = process.env.DATABASE_URL;
if (!connection?.startsWith("file:")) {
  throw new Error("Configure DATABASE_URL com um arquivo SQLite em api/.env.");
}

// O caminho relativo do SQLite parte da pasta que contém schema.prisma.
const filename = connection.slice("file:".length).split("?")[0];
if (!filename || filename === ":memory:") {
  throw new Error("Informe um arquivo SQLite persistente em DATABASE_URL.");
}

// O modo append cria o arquivo se estiver ausente e preserva um banco existente.
closeSync(openSync(resolve("prisma", decodeURIComponent(filename)), "a"));
