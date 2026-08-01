import { getPool } from "@/lib/db";
import { Filters } from "./filters";

export const dynamic = "force-dynamic"; // всегда свежие данные из БД, без кеша

interface Company {
  id: string;
  name: string;
  category: string | null;
  city: string | null;
  address: string | null;
  rating: number | null;
  reviews_count: number;
  site: string | null;
  phone: string | null;
}

async function getCompanies(search: string, city: string): Promise<Company[]> {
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

  const { rows } = await pool.query(
    `SELECT id, name, category, city, address, rating, reviews_count, site, phone
     FROM companies
     ${where}
     ORDER BY reviews_count DESC NULLS LAST
     LIMIT 200`,
    values
  );
  return rows;
}

async function getCities(): Promise<string[]> {
  const pool = getPool();
  const { rows } = await pool.query(
    `SELECT DISTINCT city FROM companies WHERE city IS NOT NULL ORDER BY city`
  );
  return rows.map((r) => r.city);
}

export default async function CompaniesPage({
  searchParams,
}: {
  searchParams: { search?: string; city?: string };
}) {
  const search = searchParams.search ?? "";
  const city = searchParams.city ?? "";

  const [companies, cities] = await Promise.all([
    getCompanies(search, city),
    getCities(),
  ]);

  return (
    <main style={{ maxWidth: 1100, margin: "0 auto", padding: "2rem 1rem" }}>
      <h1 style={{ marginBottom: "1rem" }}>Компании</h1>
      <Filters cities={cities} />

      <p style={{ color: "#666", marginBottom: "0.75rem" }}>
        Найдено: {companies.length}
      </p>

      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr style={{ textAlign: "left", borderBottom: "2px solid #ddd" }}>
            <th style={{ padding: "0.5rem" }}>Название</th>
            <th style={{ padding: "0.5rem" }}>Категория</th>
            <th style={{ padding: "0.5rem" }}>Город</th>
            <th style={{ padding: "0.5rem" }}>Рейтинг</th>
            <th style={{ padding: "0.5rem" }}>Отзывы</th>
            <th style={{ padding: "0.5rem" }}>Сайт</th>
          </tr>
        </thead>
        <tbody>
          {companies.map((c) => (
            <tr key={c.id} style={{ borderBottom: "1px solid #eee" }}>
              <td style={{ padding: "0.5rem" }}>{c.name}</td>
              <td style={{ padding: "0.5rem" }}>{c.category ?? "—"}</td>
              <td style={{ padding: "0.5rem" }}>{c.city ?? "—"}</td>
              <td style={{ padding: "0.5rem" }}>{c.rating ?? "—"}</td>
              <td style={{ padding: "0.5rem" }}>{c.reviews_count}</td>
              <td style={{ padding: "0.5rem" }}>
                {c.site ? (
                  <a href={c.site} target="_blank" rel="noreferrer">
                    сайт
                  </a>
                ) : (
                  "—"
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {companies.length === 0 && (
        <p style={{ marginTop: "1rem", color: "#999" }}>
          Ничего не найдено по заданным фильтрам.
        </p>
      )}
    </main>
  );
}
