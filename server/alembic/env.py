import sys
from pathlib import Path

from alembic import context
from sqlalchemy import create_engine, pool

# Ajouter le dossier server au chemin Python
SERVER_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVER_DIR))

# Charger la configuration existante et les modèles
from database import DATABASE_URL, Base
import models

# Métadonnées des modèles SQLAlchemy
target_metadata = Base.metadata

config = context.config


def run_migrations_offline():
    """Exécute les migrations sans connexion directe à la base."""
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
    """Exécute les migrations avec une connexion à la base."""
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