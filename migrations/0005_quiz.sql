-- Unit practice and unit tests (src/quiz, server/routes/quiz.ts).
--
-- One row per set the server handed out. `plan` names the questions (MCQ ids
-- with their shuffled option order, drill kinds with seeds), so a set is
-- rebuilt exactly even if the bank changes later. `answers` holds one entry
-- per question, null until answered; in practice the first answer stands.
--
-- The FIRST test a learner starts in a unit is the one that counts
-- (`counted` = 1): its score is their record and it alone earns XP. Retakes
-- are allowed, scored and shown, and change neither. A unique index makes
-- "only one counted test per unit" a fact of the database, not of the code.
CREATE TABLE quiz_sets (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  unit         INTEGER NOT NULL CHECK (unit BETWEEN 1 AND 6),
  mode         TEXT NOT NULL CHECK (mode IN ('practice', 'test')),
  plan         TEXT NOT NULL,
  answers      TEXT NOT NULL,
  total        INTEGER NOT NULL,
  created_at   INTEGER NOT NULL,
  deadline     INTEGER,              -- tests only: answers after this (plus a short grace) are refused
  finished_at  INTEGER,
  correct      INTEGER,
  counted      INTEGER NOT NULL DEFAULT 0 CHECK (counted IN (0, 1)),
  xp           INTEGER               -- counted tests only: XP earned at the finish
);
CREATE INDEX quiz_sets_user_time ON quiz_sets(user_id, created_at);
CREATE INDEX quiz_sets_user_unit ON quiz_sets(user_id, unit, mode, finished_at);
CREATE UNIQUE INDEX quiz_sets_counted ON quiz_sets(user_id, unit) WHERE counted = 1;
