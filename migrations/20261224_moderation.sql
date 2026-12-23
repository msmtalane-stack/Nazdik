-- NAZDIK moderation and timed restriction support
ALTER TABLE users ADD COLUMN suspended_until TEXT;
ALTER TABLE users ADD COLUMN moderation_reset_at TEXT;
ALTER TABLE users ADD COLUMN moderation_warning_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN moderation_notice TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN moderation_review_required INTEGER NOT NULL DEFAULT 0;
ALTER TABLE reports ADD COLUMN category TEXT NOT NULL DEFAULT 'other';
ALTER TABLE reports ADD COLUMN severity TEXT NOT NULL DEFAULT 'normal';
ALTER TABLE reports ADD COLUMN automation_action TEXT NOT NULL DEFAULT 'none';
CREATE INDEX IF NOT EXISTS idx_reports_target_created ON reports(target_user_id,created_at);
CREATE INDEX IF NOT EXISTS idx_reports_target_category ON reports(target_user_id,category,status);
