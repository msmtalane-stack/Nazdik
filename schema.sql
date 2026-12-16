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
 read_at TEXT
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
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE reports (
 id TEXT PRIMARY KEY,
 reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 target_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 reason TEXT NOT NULL,
 details TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','reviewed','dismissed','actioned')),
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
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
);
