/**
 * scripts/load-reviews.ts
 *
 * Задача 3: data/review.csv позиционируется как "свежая выгрузка для той же базы".
 * Скрипт НЕ доверяет файлу вслепую: каждая строка валидируется, невалидные
 * поля обнуляются (не выдумываются!) и логируются, полностью битые строки
 * уходят в таблицу rejected_rows, а не молча теряются.
 *
 * Запуск: npm run load:reviews
 * Выводит отчёт в консоль; подробный разбор аномалий — в ANOMALIES.md.
 */

import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { parse } from "csv-parse/sync";
import { Pool } from "pg";

const CSV_FILE = path.join(__dirname, "..", "data", "review.csv");

interface RawRow {
  id: string;
  name: string;
  category: string;
  city: string;
  address: string;
  rating: string;
  reviews_count: string;
  site: string;
  phone: string;
}

interface Anomaly {
  field: string;
  reason: string;
  raw: string;
}

interface CleanedRow {
  id: string;
  name: string;
  category: string | null;
  city: string | null;
  address: string | null;
  rating: number | null;
  reviews_count: number;
  site: string | null;
  phone: string | null;
  anomalies: Anomaly[];
}

const ID_PATTERN = /^c_\d{6}$/;
const PHONE_PATTERN = /^\+7 \(\d{3}\) \d{3}-\d{2}-\d{2}$/;

function cleanRating(raw: string, anomalies: Anomaly[]): number | null {
  if (!raw || raw.trim() === "") return null;
  if (raw.trim().toUpperCase() === "N/A") {
    anomalies.push({ field: "rating", reason: "значение 'N/A' вместо числа", raw });
    return null;
  }
  const normalized = raw.trim().replace(",", ".");
  if (normalized !== raw.trim()) {
    anomalies.push({ field: "rating", reason: "десятичная запятая вместо точки", raw });
  }
  const value = Number(normalized);
  if (Number.isNaN(value)) {
    anomalies.push({ field: "rating", reason: "не парсится как число", raw });
    return null;
  }
  if (value < 0 || value > 5) {
    anomalies.push({ field: "rating", reason: "вне диапазона 0..5", raw });
    return null; // не сохраняем невозможный рейтинг
  }
  return value;
}

function cleanReviewsCount(raw: string, anomalies: Anomaly[]): number {
  if (!raw || raw.trim() === "") return 0;
  const value = Number(raw.trim());
  if (!Number.isInteger(value)) {
    anomalies.push({ field: "reviews_count", reason: "не целое число", raw });
    return 0;
  }
  if (value < 0) {
    anomalies.push({ field: "reviews_count", reason: "отрицательное значение", raw });
    return 0;
  }
  return value;
}

function cleanPhone(raw: string, anomalies: Anomaly[]): string | null {
  if (!raw || raw.trim() === "") return null;
  if (!PHONE_PATTERN.test(raw.trim())) {
    anomalies.push({ field: "phone", reason: "не соответствует формату +7 (XXX) XXX-XX-XX", raw });
    return null;
  }
  return raw.trim();
}

function cleanSite(raw: string, anomalies: Anomaly[]): string | null {
  if (!raw || raw.trim() === "") return null;
  if (!/^https?:\/\//i.test(raw.trim())) {
    anomalies.push({ field: "site", reason: "не похоже на URL", raw });
    return null;
  }
  return raw.trim();
}

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL не задан. Скопируй .env.example в .env.");
  }

  const csvContent = fs.readFileSync(CSV_FILE, "utf-8");
  const rows: RawRow[] = parse(csvContent, {
    columns: true,
    skip_empty_lines: false, // не пропускаем пустые строки молча — считаем их аномалией
  });

  console.log(`→ Прочитано строк (включая пустые): ${rows.length}`);

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();

  let blankRows = 0;
  let duplicateIds = 0;
  let unknownIds = 0; // id, которых нет в таблице companies из задачи 1
  let rejected = 0;
  let loaded = 0;
  const anomalyCounts = new Map<string, number>();
  const seenIds = new Set<string>();

  // Множество id, уже существующих в основной таблице (из задачи 1) —
  // чтобы посчитать, сколько строк review.csv реально относится к нашей базе.
  const existingIdsRes = await client.query("SELECT id FROM companies");
  const existingIds = new Set<string>(existingIdsRes.rows.map((r: any) => r.id));

  try {
    await client.query("BEGIN");

    for (const raw of rows) {
      const isBlank = Object.values(raw).every((v) => !v || v.trim() === "");
      if (isBlank) {
        blankRows++;
        await client.query(
          `INSERT INTO rejected_rows (source_file, raw_data, reasons) VALUES ($1, $2, $3)`,
          ["review.csv", JSON.stringify(raw), ["полностью пустая строка"]]
        );
        continue;
      }

      const rowAnomalies: Anomaly[] = [];

      if (!raw.id || !ID_PATTERN.test(raw.id.trim())) {
        rowAnomalies.push({
          field: "id",
          reason: "отсутствует или не соответствует формату c_XXXXXX",
          raw: raw.id ?? "",
        });
      }

      if (raw.id && seenIds.has(raw.id)) {
        duplicateIds++;
        rowAnomalies.push({ field: "id", reason: "дубликат id внутри review.csv", raw: raw.id });
      }
      if (raw.id) seenIds.add(raw.id);

      if (raw.id && !existingIds.has(raw.id)) {
        unknownIds++;
        rowAnomalies.push({
          field: "id",
          reason: "id отсутствует в основной таблице companies (задача 1)",
          raw: raw.id,
        });
      }

      const rating = cleanRating(raw.rating, rowAnomalies);
      const reviewsCount = cleanReviewsCount(raw.reviews_count, rowAnomalies);
      const phone = cleanPhone(raw.phone, rowAnomalies);
      const site = cleanSite(raw.site, rowAnomalies);

      for (const a of rowAnomalies) {
        anomalyCounts.set(a.field, (anomalyCounts.get(a.field) ?? 0) + 1);
      }

      // Строку без валидного id загрузить некуда (это первичный ключ) —
      // такие строки уходят в rejected_rows целиком.
      if (!raw.id || !ID_PATTERN.test(raw.id.trim())) {
        rejected++;
        await client.query(
          `INSERT INTO rejected_rows (source_file, raw_data, reasons) VALUES ($1, $2, $3)`,
          ["review.csv", JSON.stringify(raw), rowAnomalies.map((a) => `${a.field}: ${a.reason}`)]
        );
        continue;
      }

      const cleaned: CleanedRow = {
        id: raw.id.trim(),
        name: raw.name?.trim() || "(без названия)",
        category: raw.category?.trim() || null,
        city: raw.city?.trim() || null,
        address: raw.address?.trim() || null,
        rating,
        reviews_count: reviewsCount,
        site,
        phone,
        anomalies: rowAnomalies,
      };

      await client.query(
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
           source_file = EXCLUDED.source_file`,
        [
          cleaned.id,
          cleaned.name,
          cleaned.category,
          cleaned.city,
          cleaned.address,
          cleaned.rating,
          cleaned.reviews_count,
          cleaned.site,
          cleaned.phone,
          "review.csv",
        ]
      );
      loaded++;
    }

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  console.log("\n=== Отчёт по review.csv ===");
  console.log(`Всего строк в файле:        ${rows.length}`);
  console.log(`Пустых строк:               ${blankRows}`);
  console.log(`Дубликатов id внутри файла: ${duplicateIds}`);
  console.log(`id, которых нет в задаче 1: ${unknownIds}`);
  console.log(`Отклонено целиком:          ${rejected}`);
  console.log(`Загружено (с очисткой):     ${loaded}`);
  console.log("Аномалии по полям:");
  for (const [field, count] of anomalyCounts.entries()) {
    console.log(`  - ${field}: ${count}`);
  }
  console.log("\nПодробности и интерпретация — в ANOMALIES.md");

  await pool.end();
}

main().catch((err) => {
  console.error("✗ Ошибка загрузки review.csv:", err);
  process.exit(1);
});
