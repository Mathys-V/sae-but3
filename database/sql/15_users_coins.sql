-- =============================================================
-- FICHIER : sql/15_users_coins.sql
-- But : solde de coins de chaque joueur (boutique EvilJV)
-- =============================================================
DROP TABLE IF EXISTS users_coins CASCADE;

CREATE TABLE users_coins (
    user_coins_id  SERIAL PRIMARY KEY,
    user_id        INTEGER NOT NULL UNIQUE,
    coins          INTEGER NOT NULL DEFAULT 0 CHECK (coins >= 0),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NULL,
    CONSTRAINT fk_users_coins_user FOREIGN KEY (user_id)
        REFERENCES users (user_id) ON DELETE CASCADE
);