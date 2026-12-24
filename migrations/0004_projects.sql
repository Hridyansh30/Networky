-- Networky: playground projects saved to the account (cloud), for signed-in
-- learners. Guests keep saving in their browser (IndexedDB), as before.
--
-- The network is stored as the same JSON text as a .networky.json file and
-- is re-validated (deserialize) on every write. Caps keep the free D1 plan
-- (500 MB per database) safe: see PROJECT_LIMITS in server/routes/projects.ts.
-- Rows stay until the learner deletes them or their account.
CREATE TABLE projects (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  network       TEXT NOT NULL,
  device_count  INTEGER NOT NULL,
  bytes         INTEGER NOT NULL,
  starred       INTEGER NOT NULL DEFAULT 0,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL,
  -- Write counter for the daily cap: 'YYYY-MM-DD' (UTC) and saves that day.
  save_day      TEXT NOT NULL,
  saves         INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX projects_by_user ON projects (user_id, updated_at DESC);
