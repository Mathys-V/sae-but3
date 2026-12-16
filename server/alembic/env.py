import os
import sys
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import create_engine, pool

from alembic import context

# Ajouter le dossier server au chemin Python
SERVER_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVER_DIR))

# Charger le .env situé dans le dossier database
ENV_FILE = SERVER_DIR.parent / "database" / ".env"

if ENV_FILE.exists():
    load_dotenv(ENV_FILE)

import models  # noqa: E402, F401
from database import Base  # noqa: E402

# Récupérer l'URL de connexion
DATABASE_URL = os.getenv("ALEMBIC_DATABASE_URL")

if not DATABASE_URL:
    raise RuntimeError(
        "ALEMBIC_DATABASE_URL n'est pas définie. "
        "Aucune migration ne sera exécutée."
    )

if DATABASE_URL.startswith("postgresql://"):
    DATABASE_URL = DATABASE_URL.replace(
        "postgresql://", "postgresql+psycopg2://", 1
    )

target_metadata = Base.metadata
config = context.config


def run_migrations_offline():
    """Exécute les migrations sans connexion directe."""
    context.configure(
        url=DATABASE_URL,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
    )

    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online():
    """Exécute les migrations avec une connexion."""
    engine = create_engine(DATABASE_URL, poolclass=pool.NullPool)

    with engine.connect() as connection:
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            compare_type=True,
        )

        with context.begin_transaction():
            context.run_migrations()

    engine.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()