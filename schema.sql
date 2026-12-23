-- NAZDIK live D1 schema snapshot. This file documents production schema; it is not a migration.
PRAGMA foreign_keys = ON;

CREATE TABLE app_settings (
 key TEXT PRIMARY KEY,
 value TEXT NOT NULL,
 updated_by TEXT REFERENCES users(id),
 updated_at TEXT NOT NULL
);

CREATE TABLE audit_logs (
 id TEXT PRIMARY KEY,
 actor_id TEXT REFERENCES users(id),
 action TEXT NOT NULL,
 target_id TEXT,
 metadata TEXT NOT NULL DEFAULT '{}',
 created_at TEXT NOT NULL
);

CREATE TABLE blocks (
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 target_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 created_at TEXT NOT NULL,
 PRIMARY KEY(user_id,target_user_id),
 CHECK(user_id <> target_user_id)
);

CREATE TABLE conversation_members (
 conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 PRIMARY KEY(conversation_id,user_id)
);

CREATE TABLE conversation_starts (conversation_id TEXT PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at TEXT NOT NULL);

CREATE TABLE conversations (
 id TEXT PRIMARY KEY,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
);

CREATE TABLE favorites (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY(user_id,target_user_id),
  CHECK(user_id <> target_user_id)
);

CREATE TABLE likes (
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 target_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 created_at TEXT NOT NULL,
 PRIMARY KEY(user_id,target_user_id),
 CHECK(user_id <> target_user_id)
);

CREATE TABLE messages (
 id TEXT PRIMARY KEY,
 conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
 sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 body TEXT NOT NULL,
 created_at TEXT NOT NULL,
 read_at TEXT,
 kind TEXT NOT NULL DEFAULT 'text',
 media_data TEXT,
 media_mime TEXT,
 media_name TEXT,
 hidden_for_sender INTEGER NOT NULL DEFAULT 0,
 hidden_for_recipient INTEGER NOT NULL DEFAULT 0,
 deleted_for_everyone INTEGER NOT NULL DEFAULT 0,
 view_once INTEGER NOT NULL DEFAULT 0,
 opened_at TEXT,
 expires_at TEXT
);

CREATE TABLE payment_intents (
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 amount INTEGER NOT NULL CHECK(amount > 0),
 currency TEXT NOT NULL DEFAULT 'IRR',
 status TEXT NOT NULL CHECK(status IN ('created','pending','paid','failed','refunded')),
 gateway TEXT NOT NULL,
 gateway_ref TEXT,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
);

CREATE TABLE payments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id TEXT NOT NULL REFERENCES plans(id),
  amount_irr INTEGER NOT NULL CHECK(amount_irr > 0),
  authority TEXT UNIQUE,
  ref_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','paid','failed','refunded')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  paid_at TEXT
);

CREATE TABLE plans (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  price_irr INTEGER NOT NULL CHECK(price_irr >= 0),
  duration_days INTEGER NOT NULL CHECK(duration_days > 0),
  active INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  age INTEGER NOT NULL CHECK(age BETWEEN 18 AND 99),
  gender TEXT NOT NULL CHECK(gender IN ('زن','مرد','دیگر')),
  city TEXT NOT NULL,
  height_cm INTEGER,
  bio TEXT NOT NULL DEFAULT '',
  photo_key TEXT,
  visibility TEXT NOT NULL DEFAULT 'public' CHECK(visibility IN ('public','hidden')),
  latitude REAL,
  longitude REAL,
  presence_mode TEXT NOT NULL DEFAULT 'online' CHECK(presence_mode IN ('online','offline')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE reports (
 id TEXT PRIMARY KEY,
 reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 target_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 reason TEXT NOT NULL,
 details TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','reviewed','dismissed','actioned')),
 category TEXT NOT NULL DEFAULT 'other',
 severity TEXT NOT NULL DEFAULT 'normal',
 automation_action TEXT NOT NULL DEFAULT 'none',
 created_at TEXT NOT NULL
);

CREATE TABLE sessions (
 token_hash TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 expires_at TEXT NOT NULL,
 created_at TEXT NOT NULL
);

CREATE TABLE subscriptions (
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 plan_code TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('pending','active','expired','cancelled','failed')),
 starts_at TEXT,
 ends_at TEXT,
 gateway TEXT,
 gateway_ref TEXT,
 created_at TEXT NOT NULL
);

CREATE TABLE users (
 id TEXT PRIMARY KEY,
 identifier TEXT NOT NULL UNIQUE,
 identifier_type TEXT NOT NULL CHECK(identifier_type IN ('email','phone')),
 password_hash TEXT NOT NULL,
 display_name TEXT NOT NULL,
 gender TEXT NOT NULL CHECK(gender IN ('مرد','زن','other')),
 city TEXT NOT NULL DEFAULT '',
 age INTEGER NOT NULL CHECK(age >= 18 AND age <= 99),
 height_cm INTEGER,
 bio TEXT NOT NULL DEFAULT '',
 photo_key TEXT,
 role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','owner','moderator')),
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended','deleted')),
 suspended_until TEXT,
 moderation_reset_at TEXT,
 moderation_warning_count INTEGER NOT NULL DEFAULT 0,
 moderation_notice TEXT NOT NULL DEFAULT '',
 moderation_review_required INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
);


CREATE TABLE call_sessions (
 id TEXT PRIMARY KEY,
 conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
 caller_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 callee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 kind TEXT NOT NULL CHECK(kind IN ('audio','video')),
 status TEXT NOT NULL DEFAULT 'ringing' CHECK(status IN ('ringing','accepted','rejected','ended','missed')),
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 ended_at TEXT
);
CREATE TABLE call_signals (
 id TEXT PRIMARY KEY,
 call_id TEXT NOT NULL REFERENCES call_sessions(id) ON DELETE CASCADE,
 sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 signal_type TEXT NOT NULL,
 payload TEXT NOT NULL,
 created_at TEXT NOT NULL
);
CREATE INDEX idx_call_signals_call_created ON call_signals(call_id,created_at);
CREATE INDEX idx_call_sessions_callee_status ON call_sessions(callee_id,status,created_at);

CREATE TABLE email_otp_challenges (
 id TEXT PRIMARY KEY,
 identifier TEXT NOT NULL,
 code_hash TEXT NOT NULL,
 expires_at TEXT NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL,
 purpose TEXT NOT NULL CHECK(purpose IN ('register','login')),
 used_at TEXT
);
CREATE INDEX idx_email_otp_identifier_purpose ON email_otp_challenges(identifier,purpose,created_at);


-- User-selected reciprocal discovery preferences.
CREATE TABLE matching_preferences (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  seeking_gender TEXT NOT NULL CHECK(seeking_gender IN ('زن','مرد','دیگر','همه')),
  intent TEXT NOT NULL CHECK(intent IN ('دوستی','ازدواج','آشنایی')),
  min_age INTEGER NOT NULL DEFAULT 18 CHECK(min_age BETWEEN 18 AND 99),
  max_age INTEGER NOT NULL DEFAULT 99 CHECK(max_age BETWEEN 18 AND 99),
  interests TEXT NOT NULL DEFAULT '',
  personality TEXT NOT NULL DEFAULT 'متعادل',
  chat_style TEXT NOT NULL DEFAULT 'متعادل',
  updated_at TEXT NOT NULL,
  CHECK(min_age <= max_age)
);
CREATE INDEX idx_matching_preferences_gender_age ON matching_preferences(seeking_gender,min_age,max_age);
CREATE INDEX idx_matching_preferences_intent ON matching_preferences(intent,personality);


CREATE TABLE IF NOT EXISTS game_scores (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 game_key TEXT NOT NULL DEFAULT 'dino',
 high_score INTEGER NOT NULL DEFAULT 0 CHECK(high_score >= 0),
 updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_game_scores_leaderboard ON game_scores(game_key,high_score DESC,updated_at);
