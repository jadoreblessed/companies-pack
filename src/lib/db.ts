import { Pool } from "pg";

// Единый пул соединений на всё приложение (скрипты и Next.js).
// DATABASE_URL берётся из .env (см. .env.example) — секретов в коде нет.
declare global {
  // eslint-disable-next-line no-var
  var _pgPool: Pool | undefined;
}

export function getPool(): Pool {
  if (!process.env.DATABASE_URL) {
    throw new Error(
      "DATABASE_URL не задан. Скопируй .env.example в .env и заполни."
    );
  }

  if (!global._pgPool) {
    global._pgPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 5,
    });
  }
  return global._pgPool;
}
