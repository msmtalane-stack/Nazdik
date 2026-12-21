-- NAZDIK matching preferences: additive migration; existing users and data remain unchanged.
CREATE TABLE IF NOT EXISTS matching_preferences (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  seeking_gender TEXT NOT NULL CHECK(seeking_gender IN ('زن','مرد','دیگر','همه')),
  intent TEXT NOT NULL CHECK(intent IN ('دوستی','ازدواج','آشنایی')),
  min_age INTEGER NOT NULL DEFAULT 18 CHECK(min_age BETWEEN 18 AND 99),
  max_age INTEGER NOT NULL DEFAULT 99 CHECK(max_age BETWEEN 18 AND 99),
  interests TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  CHECK(min_age <= max_age)
);
CREATE INDEX IF NOT EXISTS idx_matching_preferences_gender_age
ON matching_preferences(seeking_gender, min_age, max_age);
