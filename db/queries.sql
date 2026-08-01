-- queries.sql
-- 3 запроса из задачи 1

-- 1) Топ-5 категорий по числу компаний
SELECT
    category,
    COUNT(*) AS companies_count
FROM companies
WHERE category IS NOT NULL
GROUP BY category
ORDER BY companies_count DESC
LIMIT 5;

-- 2) Средний рейтинг по городам среди компаний с 10+ отзывами
SELECT
    city,
    ROUND(AVG(rating), 2) AS avg_rating,
    COUNT(*) AS companies_count
FROM companies
WHERE reviews_count >= 10
  AND rating IS NOT NULL
  AND city IS NOT NULL
GROUP BY city
ORDER BY avg_rating DESC;

-- 3) Доля компаний с сайтом по категориям
SELECT
    category,
    COUNT(*) AS total,
    COUNT(site) AS with_site,
    ROUND(COUNT(site)::NUMERIC / COUNT(*) * 100, 1) AS pct_with_site
FROM companies
WHERE category IS NOT NULL
GROUP BY category
ORDER BY pct_with_site DESC;
