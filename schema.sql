-- NAZDIK schema snapshot generated from live production D1.
-- Refresh this file whenever production schema changes.
PRAGMA foreign_keys = ON;

CREATE TABLE api_rate_limits (bucket_key TEXT PRIMARY KEY, window_start INTEGER NOT NULL, request_count INTEGER NOT NULL DEFAULT 0);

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

CREATE TABLE call_sessions (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE, caller_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, callee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL CHECK(kind IN ('audio','video')), status TEXT NOT NULL DEFAULT 'ringing' CHECK(status IN ('ringing','accepted','rejected','ended','missed')), created_at TEXT NOT NULL, updated_at TEXT NOT NULL, ended_at TEXT);

CREATE TABLE call_signals (id TEXT PRIMARY KEY, call_id TEXT NOT NULL REFERENCES call_sessions(id) ON DELETE CASCADE, sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, signal_type TEXT NOT NULL, payload TEXT NOT NULL, created_at TEXT NOT NULL);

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

CREATE TABLE date_plans (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, created_by TEXT NOT NULL, place_name TEXT NOT NULL, city TEXT NOT NULL, scheduled_at TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'proposed', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, public_place INTEGER NOT NULL DEFAULT 1 CHECK(public_place IN (0,1)));

CREATE TABLE duo_room_answers (id TEXT PRIMARY KEY, room_id TEXT NOT NULL, user_id TEXT NOT NULL, answer TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(room_id,user_id));

CREATE TABLE duo_rooms (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, created_by TEXT NOT NULL, question_index INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'active', created_at TEXT NOT NULL, updated_at TEXT NOT NULL);

CREATE TABLE email_otp_challenges (id TEXT PRIMARY KEY, identifier TEXT NOT NULL, code_hash TEXT NOT NULL, expires_at TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, used_at TEXT, purpose TEXT NOT NULL DEFAULT 'login');

CREATE TABLE favorites (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY(user_id,target_user_id),
  CHECK(user_id <> target_user_id)
);

CREATE TABLE game_scores (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 game_key TEXT NOT NULL DEFAULT 'dino',
 high_score INTEGER NOT NULL DEFAULT 0 CHECK(high_score >= 0),
 updated_at TEXT NOT NULL
);

CREATE TABLE likes (
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 target_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 created_at TEXT NOT NULL,
 PRIMARY KEY(user_id,target_user_id),
 CHECK(user_id <> target_user_id)
);

CREATE TABLE matching_preferences (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  seeking_gender TEXT NOT NULL CHECK(seeking_gender IN ('زن','مرد','دیگر','همه')),
  intent TEXT NOT NULL CHECK(intent IN ('دوستی','ازدواج','آشنایی')),
  min_age INTEGER NOT NULL DEFAULT 18 CHECK(min_age BETWEEN 18 AND 99),
  max_age INTEGER NOT NULL DEFAULT 99 CHECK(max_age BETWEEN 18 AND 99),
  interests TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL, personality TEXT NOT NULL DEFAULT 'متعادل', chat_style TEXT NOT NULL DEFAULT 'متعادل',
  CHECK(min_age <= max_age)
);

CREATE TABLE messages (
 id TEXT PRIMARY KEY,
 conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
 sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 body TEXT NOT NULL,
 created_at TEXT NOT NULL,
 read_at TEXT
, kind TEXT NOT NULL DEFAULT 'text', media_data TEXT, media_mime TEXT, media_name TEXT, hidden_for_sender INTEGER NOT NULL DEFAULT 0, hidden_for_recipient INTEGER NOT NULL DEFAULT 0, deleted_for_everyone INTEGER NOT NULL DEFAULT 0, view_once INTEGER NOT NULL DEFAULT 0, opened_at TEXT, expires_at TEXT, view_once_duration INTEGER NOT NULL DEFAULT 10 CHECK(view_once_duration IN (3,10,30)));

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
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
, latitude REAL, longitude REAL, presence_mode TEXT NOT NULL DEFAULT 'online' CHECK(presence_mode IN ('online','offline')));

CREATE TABLE reports (
 id TEXT PRIMARY KEY,
 reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 target_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 reason TEXT NOT NULL,
 details TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','reviewed','dismissed','actioned')),
 created_at TEXT NOT NULL
, category TEXT NOT NULL DEFAULT 'other', severity TEXT NOT NULL DEFAULT 'normal', automation_action TEXT NOT NULL DEFAULT 'none');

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
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
, suspended_until TEXT, moderation_reset_at TEXT, moderation_warning_count INTEGER NOT NULL DEFAULT 0, moderation_notice TEXT NOT NULL DEFAULT '', moderation_review_required INTEGER NOT NULL DEFAULT 0);

CREATE TABLE verification_requests (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, method TEXT NOT NULL DEFAULT 'manual', reference_note TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, reviewed_at TEXT, reviewed_by TEXT);

CREATE INDEX idx_api_rate_limits_window ON api_rate_limits(window_start);

CREATE INDEX idx_call_sessions_callee_status ON call_sessions(callee_id,status,created_at);

CREATE INDEX idx_call_signals_call_created ON call_signals(call_id,created_at);

CREATE INDEX idx_conversation_starts_user ON conversation_starts(user_id,created_at);

CREATE INDEX idx_date_plans_conversation ON date_plans(conversation_id,created_at);

CREATE INDEX idx_duo_rooms_conversation ON duo_rooms(conversation_id,status);

CREATE INDEX idx_email_otp_identifier_created ON email_otp_challenges(identifier, created_at);

CREATE INDEX idx_game_scores_leaderboard ON game_scores(game_key,high_score DESC,updated_at);

CREATE INDEX idx_matching_preferences_gender_age
ON matching_preferences(seeking_gender, min_age, max_age);

CREATE INDEX idx_matching_preferences_intent ON matching_preferences(intent,personality);

CREATE INDEX idx_messages_conversation ON messages(conversation_id,created_at);

CREATE INDEX idx_payments_user ON payments(user_id,created_at);

CREATE INDEX idx_reports_target_category ON reports(target_user_id,category,status);

CREATE INDEX idx_reports_target_created ON reports(target_user_id,created_at);

CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE INDEX idx_subscriptions_user ON subscriptions(user_id,ends_at);

CREATE INDEX idx_verification_user_status ON verification_requests(user_id,status);
