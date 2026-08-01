import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db";

// GET /api/companies?search=...&city=...
// Серверный Route Handler — данные тянутся из Postgres здесь,
// никаких запросов к БД с клиента и никаких секретов в браузере.
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const search = searchParams.get("search")?.trim() ?? "";
  const city = searchParams.get("city")?.trim() ?? "";

  const pool = getPool();
  const conditions: string[] = [];
  const values: string[] = [];

  if (search) {
    values.push(`%${search}%`);
    conditions.push(`name ILIKE $${values.length}`);
  }
  if (city) {
    values.push(city);
    conditions.push(`city = $${values.length}`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

  try {
    const { rows } = await pool.query(
      `SELECT id, name, category, city, address, rating, reviews_count, site, phone
       FROM companies
       ${where}
       ORDER BY reviews_count DESC NULLS LAST
       LIMIT 200`,
      values
    );

    const cities = await pool.query(
      `SELECT DISTINCT city FROM companies WHERE city IS NOT NULL ORDER BY city`
    );

    return NextResponse.json({
      companies: rows,
      cities: cities.rows.map((r) => r.city),
    });
  } catch (err) {
    console.error(err);
    return NextResponse.json(
      { error: "Не удалось получить данные из базы" },
      { status: 500 }
    );
  }
}
