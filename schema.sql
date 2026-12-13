PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
 id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL,
 role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','owner')),
 verified INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'active',
 age INTEGER, gender TEXT, city TEXT, looking_for TEXT, bio TEXT DEFAULT '',
 totp_secret TEXT, totp_enabled INTEGER NOT NULL DEFAULT 0,
 created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS otp_codes (
 email TEXT PRIMARY KEY, digest TEXT NOT NULL, expires_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS plans (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, duration_days INTEGER NOT NULL,
 price_toman INTEGER NOT NULL CHECK(price_toman>=0), active INTEGER NOT NULL DEFAULT 1,
 updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS subscriptions (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), plan_id TEXT NOT NULL REFERENCES plans(id),
 starts_at INTEGER, ends_at INTEGER, status TEXT NOT NULL DEFAULT 'pending', payment_id TEXT
);
CREATE TABLE IF NOT EXISTS payments (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), plan_id TEXT NOT NULL REFERENCES plans(id),
 amount_toman INTEGER NOT NULL, amount_rial INTEGER NOT NULL, authority TEXT UNIQUE,
 ref_id TEXT, status TEXT NOT NULL DEFAULT 'pending', created_at INTEGER NOT NULL, verified_at INTEGER
);
CREATE TABLE IF NOT EXISTS messages (
 id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, sender_id TEXT NOT NULL REFERENCES users(id),
 body TEXT NOT NULL, created_at INTEGER NOT NULL, read_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id,created_at);
CREATE TABLE IF NOT EXISTS admin_audit (
 id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, action TEXT NOT NULL, target_id TEXT,
 detail_json TEXT, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS blocks (
 blocker_id TEXT NOT NULL, blocked_id TEXT NOT NULL, created_at INTEGER NOT NULL,
 PRIMARY KEY(blocker_id,blocked_id)
);
INSERT OR IGNORE INTO plans(id,name,duration_days,price_toman,active,updated_at)
VALUES('monthly','اشتراک یک‌ماهه',30,100000,1,unixepoch()*1000);


-- Safety, privacy and moderation extensions
CREATE TABLE IF NOT EXISTS reports (
 id TEXT PRIMARY KEY, reporter_id TEXT NOT NULL REFERENCES users(id), reported_user_id TEXT NOT NULL REFERENCES users(id),
 reason TEXT NOT NULL, details TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'open', created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS favorites (
 user_id TEXT NOT NULL REFERENCES users(id), profile_id TEXT NOT NULL REFERENCES users(id), created_at INTEGER NOT NULL,
 PRIMARY KEY(user_id,profile_id), CHECK(user_id <> profile_id)
);
CREATE TABLE IF NOT EXISTS consent_records (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), consent_type TEXT NOT NULL, version TEXT NOT NULL, accepted_at INTEGER NOT NULL, revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status,created_at);
CREATE INDEX IF NOT EXISTS idx_users_discovery ON users(status,verified,city,age,gender);
