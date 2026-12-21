-- Add optional personality signals for better recommendation ranking.
ALTER TABLE matching_preferences ADD COLUMN personality TEXT NOT NULL DEFAULT 'متعادل';
ALTER TABLE matching_preferences ADD COLUMN chat_style TEXT NOT NULL DEFAULT 'متعادل';
CREATE INDEX IF NOT EXISTS idx_matching_preferences_intent ON matching_preferences(intent,personality);