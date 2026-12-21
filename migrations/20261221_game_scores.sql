CREATE TABLE IF NOT EXISTS game_scores (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 game_key TEXT NOT NULL DEFAULT 'dino',
 high_score INTEGER NOT NULL DEFAULT 0 CHECK(high_score >= 0),
 updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_game_scores_leaderboard ON game_scores(game_key,high_score DESC,updated_at);