-- =============================================================
-- FICHIER : sql/18_users_items.sql
-- But : objets possédés par les joueurs (une fois acheté, acquis pour toujours)
-- =============================================================
DROP TABLE IF EXISTS users_items CASCADE;

CREATE TABLE users_items (
    user_item_id  SERIAL PRIMARY KEY,
    user_id       INTEGER NOT NULL,
    item_id       INTEGER NOT NULL,
    acquired_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_users_items UNIQUE (user_id, item_id),   -- impossible d'acheter 2 fois
    CONSTRAINT fk_users_items_user FOREIGN KEY (user_id)
        REFERENCES users (user_id) ON DELETE CASCADE,
    CONSTRAINT fk_users_items_item FOREIGN KEY (item_id)
        REFERENCES shop_items (item_id)
);