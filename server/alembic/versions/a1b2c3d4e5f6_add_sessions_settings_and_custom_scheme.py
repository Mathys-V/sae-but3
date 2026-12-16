"""add sessions settings and custom control scheme

Revision ID: a1b2c3d4e5f6
Revises: 9df40ec3cc2f
Create Date: 2026-12-09 15:53:00.000000

"""

from typing import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "a1b2c3d4e5f6"
down_revision: str | None = "9df40ec3cc2f"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_CONSTRAINT_NAME = "user_settings_control_scheme_check"


def upgrade() -> None:
    """Ajoute sessions.settings (JSONB) et autorise control_scheme='custom'."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    if "sessions" in inspector.get_table_names():
        session_cols = {col["name"] for col in inspector.get_columns("sessions")}
        if "settings" not in session_cols:
            op.add_column(
                "sessions",
                sa.Column("settings", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
            )

    op.drop_constraint(_CONSTRAINT_NAME, "user_settings", type_="check")
    op.create_check_constraint(
        _CONSTRAINT_NAME,
        "user_settings",
        "control_scheme IN ('arrows', 'letters', 'zqsd', 'custom')",
    )


def downgrade() -> None:
    """Restaure l'ancienne contrainte et retire sessions.settings."""
    op.drop_constraint(_CONSTRAINT_NAME, "user_settings", type_="check")
    op.create_check_constraint(
        _CONSTRAINT_NAME,
        "user_settings",
        "control_scheme IN ('arrows', 'letters', 'zqsd')",
    )
    op.drop_column("sessions", "settings")
