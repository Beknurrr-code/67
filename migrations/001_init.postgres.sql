-- Күн-шатыр v4: схема БД для Postgres / Supabase. Типы те же, что в SQLite-версии (JSON — TEXT, флаги — INTEGER,
-- время — ISO-строка), поэтому серверный код один для обоих драйверов.
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  pass_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('resident','installer','akimat')),
  name TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT 'astana',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS installers (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  company TEXT NOT NULL DEFAULT '',
  cities TEXT NOT NULL DEFAULT '[]',     -- JSON: ["astana", ...]
  districts TEXT NOT NULL DEFAULT '[]',  -- JSON: id районов работы
  phone TEXT NOT NULL DEFAULT '',
  about TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS houses (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  city TEXT NOT NULL,
  district TEXT,
  title TEXT NOT NULL,
  ring TEXT NOT NULL,                    -- JSON [[lon,lat],...]
  roof_h REAL NOT NULL,
  flat INTEGER NOT NULL,
  panels INTEGER NOT NULL,
  has_coal INTEGER NOT NULL,
  metrics TEXT NOT NULL,                 -- JSON: roofM2, kwp, kwhYear, savingsYear, paybackYears, co2Tons, yieldSource
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS leads (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  house_id TEXT REFERENCES houses(id) ON DELETE SET NULL,
  city TEXT NOT NULL,
  district TEXT,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  roof_m2 REAL NOT NULL,
  kwp REAL NOT NULL,
  measures TEXT NOT NULL DEFAULT '[]',
  contact_name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  consent_at TEXT NOT NULL,              -- согласие на обработку данных (время)
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','assigned','in_work','done','cancelled')),
  installer_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS leads_status_city ON leads(status, city);
CREATE INDEX IF NOT EXISTS leads_installer ON leads(installer_id);
CREATE INDEX IF NOT EXISTS houses_user ON houses(user_id);
CREATE TABLE IF NOT EXISTS login_attempts (
  key TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS login_attempts_key ON login_attempts(key, at);

-- Supabase: закрываем таблицы от прямого доступа из браузера (anon key). Доступ только через серверные функции.
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE installers ENABLE ROW LEVEL SECURITY;
ALTER TABLE houses ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE login_attempts ENABLE ROW LEVEL SECURITY;
