-- Networky phase 8: the AI tutor and contests.

-- The tutor's daily allowance. One row per learner per UTC day, plus one row
-- per day with user_id '*' for the whole site (the free Workers AI plan gives
-- 10,000 neurons a day to the whole account, not to each learner).
--
-- A counter, unlike the judge's caches, because there is no record to rebuild
-- it from: questions and answers are deliberately not stored.
-- No foreign key: the site row names no user. Account deletion removes a
-- learner's rows by hand (server/routes/account.ts).
CREATE TABLE tutor_usage (
  day      TEXT NOT NULL,     -- 'YYYY-MM-DD', UTC
  user_id  TEXT NOT NULL,     -- a user id, or '*' for the site total
  count    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, user_id)
);

-- Contests (src/contests). The contests themselves are defined in code; these
-- tables hold who entered and what they submitted.
--
-- Kept apart from the practice tables on purpose: contest submits give no XP
-- and no solved marks, and the judge's cache rebuild (server/judge.ts) never
-- reads them, so practice and contests cannot interfere.

-- One row per learner per contest. started_at starts THEIR clock.
CREATE TABLE contest_entries (
  contest     TEXT NOT NULL,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  started_at  INTEGER NOT NULL,
  virtual     INTEGER NOT NULL,      -- 1 = entered after the live window ended
  PRIMARY KEY (contest, user_id)
);

-- One attempt per learner, contest and problem, with a server-drawn seed:
-- on a randomized problem every entrant solves a different network.
CREATE TABLE contest_attempts (
  id            TEXT PRIMARY KEY,
  contest       TEXT NOT NULL,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slug          TEXT NOT NULL,
  spec_version  INTEGER NOT NULL,
  seed          INTEGER,
  network       TEXT,                -- the autosaved draft
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL,
  UNIQUE (contest, user_id, slug)
);

-- Graded contest submits. No network is kept, only its hash (copy detection):
-- about 200 bytes a row plus the redacted report.
CREATE TABLE contest_submissions (
  id            TEXT PRIMARY KEY,    -- made by the client, so a retry is recognised
  contest       TEXT NOT NULL,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  attempt_id    TEXT NOT NULL REFERENCES contest_attempts(id) ON DELETE CASCADE,
  slug          TEXT NOT NULL,
  raw_score     INTEGER NOT NULL,
  max_score     INTEGER NOT NULL,
  passed        INTEGER NOT NULL,
  network_hash  TEXT NOT NULL,
  report        TEXT NOT NULL,
  created_at    INTEGER NOT NULL
);
CREATE INDEX contest_submissions_board ON contest_submissions(contest, created_at);
CREATE INDEX contest_submissions_user_time ON contest_submissions(user_id, created_at);
