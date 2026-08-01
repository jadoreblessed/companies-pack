-- schema.sql
-- Схема для выгрузки компаний (data_pack: page_001..page_020.json)
--
-- Дизайн-решения:
--  * id из исходных данных (c_000001 ...) используется как естественный
--    первичный ключ — он уже уникален в источнике и стабилен между выгрузками,
--    это даёт бесплатную дедупликацию через ON CONFLICT при повторной загрузке.
--  * rating хранится как numeric(2,1) с CHECK 0..5 — вместо того чтобы молча
--    принимать мусор (важно для задачи 3, где в review.csv встречаются
--    значения вроде -3, 7.2, "N/A", "4,5").
--  * reviews_count — integer с CHECK >= 0.
--  * site/phone не нормализуем в отдельные таблицы: это плоские атрибуты
--    одной сущности, отдельная таблица дала бы только лишние JOIN без
--    практической пользы на объёме ~1000 записей.
--  * updated_at обновляется триггером при UPSERT, чтобы было видно,
--    какие записи пришли из повторной/поздней загрузки (review.csv).

CREATE TABLE IF NOT EXISTS companies (
    id             TEXT PRIMARY KEY,
    name           TEXT NOT NULL,
    category       TEXT,
    city           TEXT,
    address        TEXT,
    rating         NUMERIC(2,1) CHECK (rating IS NULL OR (rating >= 0 AND rating <= 5)),
    reviews_count  INTEGER NOT NULL DEFAULT 0 CHECK (reviews_count >= 0),
    site           TEXT,
    phone          TEXT,
    source_file    TEXT,           -- из какого файла/партии пришла запись (аудит)
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Индексы под реальные запросы задачи 1 и фильтр/поиск задачи 2
CREATE INDEX IF NOT EXISTS idx_companies_category ON companies (category);
CREATE INDEX IF NOT EXISTS idx_companies_city ON companies (city);
CREATE INDEX IF NOT EXISTS idx_companies_reviews_count ON companies (reviews_count);

-- Поиск по названию (ILIKE '%...%') для /companies — обычный B-tree тут
-- бесполезен, для содержательного LIKE-поиска нужен pg_trgm.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS idx_companies_name_trgm ON companies USING gin (name gin_trgm_ops);

-- Триггер: обновлять updated_at при любом UPDATE (в т.ч. UPSERT из review.csv)
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_companies_updated_at ON companies;
CREATE TRIGGER trg_companies_updated_at
    BEFORE UPDATE ON companies
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

-- Отдельная таблица для строк review.csv, которые не прошли валидацию,
-- чтобы ничего не терять молча и было что показать в отчёте (задача 3).
CREATE TABLE IF NOT EXISTS rejected_rows (
    id             SERIAL PRIMARY KEY,
    source_file    TEXT NOT NULL,
    raw_data       JSONB NOT NULL,
    reasons        TEXT[] NOT NULL,
    rejected_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
