
import json
import os
from pathlib import Path

import psycopg2
from dotenv import load_dotenv
from sqlalchemy.engine import make_url


# --------------------------------------------------
# CONFIGURATION
# --------------------------------------------------

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

DATABASE_URL = os.getenv("DATABASE_URL")

if not DATABASE_URL:
    raise RuntimeError(
        "DATABASE_URL introuvable. Vérifie le fichier database/.env."
    )

url = make_url(DATABASE_URL)
dsn = url.set(drivername="postgresql").render_as_string(
    hide_password=False
)

# Données de démonstration
USERS = {
    "alice": 300,
    "bob": 200,
    "chloe": 600,
    "damien": 50,
    "prof": 0,
    "troll": 0,
}

ITEMS = [
    {
        "name": "DEV - Avatar Renard",
        "type": "avatar",
        "price": 50,
        "image_url": "https://placehold.co/200x200?text=Renard",
        "description": "Un avatar renard pour personnaliser son profil.",
    },
    {
        "name": "DEV - Couronne Royale",
        "type": "badge",
        "price": 80,
        "image_url": "https://placehold.co/200x200?text=Couronne",
        "description": "Une couronne réservée aux meilleurs joueurs.",
    },
    {
        "name": "DEV - Fond Galaxie",
        "type": "background",
        "price": 100,
        "image_url": "https://placehold.co/200x200?text=Galaxie",
        "description": "Un fond spatial pour son profil.",
    },
    {
        "name": "DEV - Avatar Dragon",
        "type": "avatar",
        "price": 120,
        "image_url": "https://placehold.co/200x200?text=Dragon",
        "description": "Un avatar dragon pour les aventuriers.",
    },
    {
        "name": "DEV - Badge Expert",
        "type": "badge",
        "price": 150,
        "image_url": "https://placehold.co/200x200?text=Expert",
        "description": "Un badge pour les joueurs expérimentés.",
    },
]

# Achats de démonstration : pseudo utilisateur -> nom de l'article
PURCHASES = [
    ("alice", "DEV - Avatar Renard"),
    ("bob", "DEV - Couronne Royale"),
    ("chloe", "DEV - Fond Galaxie"),
    ("chloe", "DEV - Avatar Dragon"),
    ("damien", "DEV - Avatar Renard"),
]

# Progressions fictives
PROGRESSIONS = [
    (
        "alice",
        "duck_hunt",
        {
            "level": 2,
            "score": 320,
            "completed": True,
        },
    ),
    (
        "bob",
        "quiz_variables",
        {
            "level": 1,
            "score": 100,
            "correct_answers": 2,
            "total_questions": 3,
        },
    ),
    (
        "chloe",
        "quiz_structures",
        {
            "level": 1,
            "score": 50,
            "correct_answers": 1,
            "total_questions": 1,
            "completed": True,
        },
    ),
    (
        "damien",
        "boss_final",
        {
            "level": 1,
            "score": 0,
            "completed": False,
        },
    ),
]


# --------------------------------------------------
# FONCTIONS
# --------------------------------------------------

def get_user_id(cursor, pseudo):
    cursor.execute(
        "SELECT user_id FROM users WHERE pseudo = %s",
        (pseudo,),
    )
    result = cursor.fetchone()

    if result is None:
        raise ValueError(
            f"Utilisateur introuvable : {pseudo}"
        )

    return result[0]


def create_wallet(cursor, user_id):
    cursor.execute(
        """
        INSERT INTO users_coins (user_id, coins)
        VALUES (%s, 0)
        ON CONFLICT (user_id) DO NOTHING
        """,
        (user_id,),
    )


def add_credit(cursor, user_id, amount, description):
    cursor.execute(
        """
        SELECT transaction_id
        FROM coin_transactions
        WHERE user_id = %s AND description = %s
        """,
        (user_id, description),
    )

    if cursor.fetchone():
        print(f"  Déjà présent : {description}")
        return False

    cursor.execute(
        """
        UPDATE users_coins
        SET coins = coins + %s,
            updated_at = NOW()
        WHERE user_id = %s
        """,
        (amount, user_id),
    )

    cursor.execute(
        """
        INSERT INTO coin_transactions
            (user_id, amount, source, description)
        VALUES (%s, %s, 'admin_grant', %s)
        """,
        (user_id, amount, description),
    )

    print(f"  Crédit de {amount} pièces")
    return True


def create_shop_item(cursor, item):
    cursor.execute(
        """
        INSERT INTO shop_items
        (name, type, price, image_url, description,
        active_flag, fk_shop_items_creator)
        VALUES (%s, %s, %s, %s, %s, TRUE, %s)
        ON CONFLICT (name) DO NOTHING
        """,
        (
            item["name"],
            item["type"],
            item["price"],
            item["image_url"],
            item["description"],
            5,  # Compte administrateur prof
        ),
    )

    cursor.execute(
        "SELECT item_id FROM shop_items WHERE name = %s",
        (item["name"],),
    )

    result = cursor.fetchone()

    if result is None:
        raise RuntimeError(
            f"Impossible de récupérer l'article {item['name']}"
        )

    return result[0]


def create_purchase(cursor, user_id, item_id, item_name, price):
    cursor.execute(
        """
        SELECT user_item_id
        FROM users_items
        WHERE user_id = %s AND item_id = %s
        """,
        (user_id, item_id),
    )

    if cursor.fetchone():
        print(f"  Achat déjà présent : {item_name}")
        return False

    cursor.execute(
        """
        SELECT coins
        FROM users_coins
        WHERE user_id = %s
        FOR UPDATE
        """,
        (user_id,),
    )

    wallet = cursor.fetchone()

    if wallet is None or wallet[0] < price:
        raise ValueError(
            f"Solde insuffisant pour l'achat de {item_name}"
        )

    cursor.execute(
        """
        UPDATE users_coins
        SET coins = coins - %s,
            updated_at = NOW()
        WHERE user_id = %s
        """,
        (price, user_id),
    )

    cursor.execute(
        """
        INSERT INTO users_items (user_id, item_id)
        VALUES (%s, %s)
        """,
        (user_id, item_id),
    )

    description = f"[SEED_DEV] Achat : {item_name}"

    cursor.execute(
        """
        INSERT INTO coin_transactions
            (user_id, amount, source, reference_id, description)
        VALUES (%s, %s, 'shop_purchase', %s, %s)
        """,
        (user_id, -price, item_id, description),
    )

    print(f"  Achat enregistré : {item_name} (-{price} pièces)")
    return True


def create_progress(cursor, user_id, game_key, data):
    cursor.execute(
        """
        SELECT progress_id
        FROM user_game_progress
        WHERE user_id = %s AND game_key = %s
        """,
        (user_id, game_key),
    )

    if cursor.fetchone():
        print(f"  Progression déjà présente : {game_key}")
        return False

    cursor.execute(
        """
        INSERT INTO user_game_progress
            (user_id, game_key, data_json)
        VALUES (%s, %s, %s)
        """,
        (user_id, game_key, json.dumps(data)),
    )

    print(f"  Progression créée : {game_key}")
    return True


# --------------------------------------------------
# EXECUTION
# --------------------------------------------------

def main():
    print("========================================")
    print(" INSTALLATION DES DONNEES DE DEMONSTRATION")
    print("========================================")
    print(f"Hôte : {url.host}")
    print(f"Base : {url.database}")
    print(f"Utilisateur : {url.username}")
    print()

    confirmation = input(
        "Tapez SEED DEV pour confirmer l'installation : "
    )

    if confirmation != "SEED DEV":
        print("Installation annulée.")
        return

    connection = psycopg2.connect(dsn)

    try:
        with connection:
            with connection.cursor() as cursor:

                # 1. Portefeuilles
                print("\n=== PORTEFEUILLES ===")

                user_ids = {}

                for pseudo, initial_balance in USERS.items():
                    user_id = get_user_id(cursor, pseudo)
                    user_ids[pseudo] = user_id

                    create_wallet(cursor, user_id)

                    if initial_balance > 0:
                        description = (
                            f"[SEED_DEV] Dotation initiale {pseudo}"
                        )

                        add_credit(
                            cursor,
                            user_id,
                            initial_balance,
                            description,
                        )
                    else:
                        print(f"  Portefeuille vérifié : {pseudo}")

                # 2. Articles
                print("\n=== ARTICLES DE BOUTIQUE ===")

                item_ids = {}

                for item in ITEMS:
                    item_id = create_shop_item(cursor, item)
                    item_ids[item["name"]] = item_id
                    print(
                        f"  Article disponible : {item['name']} "
                        f"(ID {item_id})"
                    )

                # 3. Achats
                print("\n=== ACHATS ===")

                for pseudo, item_name in PURCHASES:
                    item = next(
                        item for item in ITEMS
                        if item["name"] == item_name
                    )

                    create_purchase(
                        cursor,
                        user_ids[pseudo],
                        item_ids[item_name],
                        item_name,
                        item["price"],
                    )

                # 4. Progressions
                print("\n=== PROGRESSIONS DE JEUX ===")

                for pseudo, game_key, data in PROGRESSIONS:
                    create_progress(
                        cursor,
                        user_ids[pseudo],
                        game_key,
                        data,
                    )

                # 5. Vérification des soldes
                print("\n=== SOLDES FINAUX ===")

                cursor.execute(
                    """
                    SELECT u.pseudo, uc.coins
                    FROM users u
                    JOIN users_coins uc
                        ON uc.user_id = u.user_id
                    ORDER BY u.user_id
                    """
                )

                for pseudo, coins in cursor.fetchall():
                    print(f"  {pseudo} : {coins} pièces")

        print("\n========================================")
        print(" INSTALLATION TERMINEE AVEC SUCCES")
        print("========================================")
        print("Les modifications ont été validées.")

    except Exception:
        connection.rollback()
        print("\nERREUR : annulation de toutes les modifications.")
        raise

    finally:
        connection.close()


if __name__ == "__main__":
    main()
