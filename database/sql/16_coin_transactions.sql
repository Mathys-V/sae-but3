-- =============================================================
-- FICHIER : sql/16_coin_transactions.sql
-- But : journal immuable des gains/dépenses de coins (source de vérité du solde)
-- =============================================================
DROP TABLE IF EXISTS coin_transactions CASCADE;

CREATE TABLE coin_transactions (
    transaction_id SERIAL PRIMARY KEY,
    user_id        INTEGER NOT NULL,
    amount         INTEGER NOT NULL CHECK (amount <> 0),
    source         VARCHAR(30) NOT NULL
                   CHECK (source IN ('game_reward', 'shop_purchase', 'admin_grant')),
    reference_id   INTEGER NULL,          -- game_id (gain) ou item_id (achat), selon source
    description    VARCHAR(200) NULL,     -- ex. 'Victoire — Quiz Variables'
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_coin_tr_user FOREIGN KEY (user_id)
        REFERENCES users (user_id) ON DELETE CASCADE
);

CREATE INDEX idx_coin_tr_user ON coin_transactions (user_id, created_at);