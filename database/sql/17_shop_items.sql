-- =============================================================
-- FICHIER : sql/17_shop_items.sql
-- But : catalogue de la boutique (objets cosmétiques — photos)
-- =============================================================
DROP TABLE IF EXISTS shop_items CASCADE;

CREATE TABLE shop_items (
    item_id           SERIAL PRIMARY KEY,
    name              VARCHAR(60) NOT NULL UNIQUE,
    type              VARCHAR(30) NOT NULL,
    price             INTEGER NOT NULL CHECK (price > 0),
    image_url         VARCHAR(255) NOT NULL,   -- la photo affichée en boutique (statique front)
    description       VARCHAR(200) NULL,
    active_flag       BOOLEAN NOT NULL DEFAULT TRUE,  -- retrait du catalogue sans suppression
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NULL,
    created_by        INTEGER NULL,
    last_modified_by  INTEGER NULL,
    CONSTRAINT fk_shop_items_creator FOREIGN KEY (created_by)
        REFERENCES users (user_id),
    CONSTRAINT fk_shop_items_modifier FOREIGN KEY (last_modified_by)
        REFERENCES users (user_id)
);