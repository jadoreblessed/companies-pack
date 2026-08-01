/**
 * scripts/load-companies.ts
 *
 * Задача 1: забрать все записи из data/page_001.json..page_020.json,
 * применить схему (db/schema.sql) и загрузить в Postgres с дедупликацией.
 *
 * Запуск: npm run load:companies
 */

import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";

const DATA_DIR = path.join(__dirname, "..", "data");
const SCHEMA_FILE = path.join(__dirname, "..", "db", "schema.sql");

interface RawCompany {
  id: string;
  name: string;
  category: string | null;
  city: string | null;
  address: string | null;
  rating: number | null;
  reviews_count: number | null;
  site: string | null;
  phone: string | null;
}

interface Page {
  page: number;
  per_page: number;
  total: number;
  items: RawCompany[];
}

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL не задан. Скопируй .env.example в .env.");
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });

  console.log("→ Применяю схему (db/schema.sql)...");
  const schemaSql = fs.readFileSync(SCHEMA_FILE, "utf-8");
  await pool.query(schemaSql);

  const files = fs
    .readdirSync(DATA_DIR)
    .filter((f) => /^page_\d+\.json$/.test(f))
    .sort();

  if (files.length === 0) {
    throw new Error(`Не нашёл page_*.json в ${DATA_DIR}`);
  }

  console.log(`→ Нашёл ${files.length} файлов выгрузки`);

  const seen = new Map<string, RawCompany>();
  let rawCount = 0;
  let duplicateCount = 0;

  for (const file of files) {
    const filePath = path.join(DATA_DIR, file);
    const page: Page = JSON.parse(fs.readFileSync(filePath, "utf-8"));

    for (const item of page.items) {
      rawCount++;
      if (seen.has(item.id)) {
        duplicateCount++;
        // В исходных данных дубликаты, которые мы видели, были identичны.
        // На случай, если попадётся конфликтующий дубль — оставляем более
        // позднюю запись и явно предупреждаем в логе.
        const prev = seen.get(item.id)!;
        if (JSON.stringify(prev) !== JSON.stringify(item)) {
          console.warn(
            `  ⚠ Конфликтующий дубликат id=${item.id} в ${file} — данные отличаются, оставляю последнюю версию`
          );
        }
      }
      seen.set(item.id, item);
    }
  }

  console.log(
    `→ Всего строк в файлах: ${rawCount}, уникальных id: ${seen.size}, дубликатов пропущено: ${duplicateCount}`
  );

  const client = await pool.connect();
  let inserted = 0;
  let updated = 0;

  try {
    await client.query("BEGIN");

    for (const company of seen.values()) {
      const res = await client.query(
        `INSERT INTO companies (id, name, category, city, address, rating, reviews_count, site, phone, source_file)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           category = EXCLUDED.category,
           city = EXCLUDED.city,
           address = EXCLUDED.address,
           rating = EXCLUDED.rating,
           reviews_count = EXCLUDED.reviews_count,
           site = EXCLUDED.site,
           phone = EXCLUDED.phone,
           source_file = EXCLUDED.source_file
         RETURNING (xmax = 0) AS inserted`,
        [
          company.id,
          company.name,
          company.category,
          company.city,
          company.address,
          company.rating,
          company.reviews_count ?? 0,
          company.site,
          company.phone,
          "data_pack",
        ]
      );
      if (res.rows[0]?.inserted) {
        inserted++;
      } else {
        updated++;
      }
    }

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  console.log(`→ Вставлено новых: ${inserted}, обновлено существующих: ${updated}`);

  const { rows } = await pool.query("SELECT COUNT(*)::int AS count FROM companies");
  console.log(`✓ Готово. Всего компаний в таблице: ${rows[0].count}`);

  await pool.end();
}

main().catch((err) => {
  console.error("✗ Ошибка загрузки:", err);
  process.exit(1);
});
