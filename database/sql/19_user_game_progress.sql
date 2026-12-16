-- =============================================================
-- FICHIER : sql/19_user_game_progress.sql
-- But : sauvegarde de la progression des joueurs dans les mini-jeux
-- =============================================================

DROP TABLE IF EXISTS user_game_progress CASCADE;

CREATE TABLE user_game_progress (
    progress_id SERIAL PRIMARY KEY,
    user_id     INTEGER NOT NULL,
    game_key    VARCHAR(50) NOT NULL,
    data_json   TEXT NOT NULL,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_user_game_progress_user
        FOREIGN KEY (user_id)
        REFERENCES users (user_id)
        ON DELETE CASCADE,

    CONSTRAINT unique_user_game_progress
        UNIQUE (user_id, game_key)
);

CREATE INDEX idx_user_game_progress_user
    ON user_game_progress (user_id);
