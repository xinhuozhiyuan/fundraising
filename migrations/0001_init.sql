CREATE TABLE IF NOT EXISTS donations (
  id TEXT PRIMARY KEY,
  donor_name TEXT NOT NULL,
  masked_name TEXT NOT NULL,
  amount REAL NOT NULL CHECK (amount > 0),
  is_anonymous INTEGER NOT NULL DEFAULT 0,
  phone TEXT,
  email TEXT,
  region TEXT,
  address_detail TEXT,
  note TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_donations_created_at ON donations(created_at DESC);

CREATE TABLE IF NOT EXISTS legacy_donations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  masked_name TEXT NOT NULL,
  amount REAL NOT NULL CHECK (amount > 0),
  year INTEGER NOT NULL DEFAULT 2025
);
