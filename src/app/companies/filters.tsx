"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

// Небольшой клиентский компонент только ради интерактивности формы —
// сам он данные не запрашивает, а просто меняет query-параметры URL,
// после чего Server Component (page.tsx) заново тянет данные из Postgres.
export function Filters({ cities }: { cities: string[] }) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [search, setSearch] = useState(searchParams.get("search") ?? "");
  const [city, setCity] = useState(searchParams.get("city") ?? "");

  function applyFilters(nextSearch: string, nextCity: string) {
    const params = new URLSearchParams();
    if (nextSearch) params.set("search", nextSearch);
    if (nextCity) params.set("city", nextCity);
    router.push(`/companies?${params.toString()}`);
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        applyFilters(search, city);
      }}
      style={{ display: "flex", gap: "0.75rem", marginBottom: "1.5rem" }}
    >
      <input
        type="text"
        placeholder="Поиск по названию..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        style={{ padding: "0.5rem", flex: 1 }}
      />
      <select
        value={city}
        onChange={(e) => {
          setCity(e.target.value);
          applyFilters(search, e.target.value);
        }}
        style={{ padding: "0.5rem" }}
      >
        <option value="">Все города</option>
        {cities.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
      <button type="submit" style={{ padding: "0.5rem 1rem" }}>
        Найти
      </button>
    </form>
  );
}
