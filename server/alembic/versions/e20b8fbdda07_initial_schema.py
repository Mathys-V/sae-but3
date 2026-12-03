
"""initial schema

Revision ID: e20b8fbdda07
Revises:
Create Date: 2026-11-28 01:38:49.413793
"""

from typing import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

NOW_DEFAULT = "now()"
SET_NULL = "SET NULL"
USERS_USER_ID = "users.user_id"
GAMES_GAME_ID = "games.game_id"
SESSIONS_SESSION_ID = "sessions.session_id"

revision: str = "e20b8fbdda07"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:

    # USERS
    op.create_table(
        "users",
        sa.Column("user_id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("pseudo", sa.String(50), nullable=False),
        sa.Column("email", sa.String(255), nullable=False),
        sa.Column("password_hash", sa.String(255), nullable=False),
        sa.Column("role", sa.String(20), server_default=sa.text("'player'"), nullable=False),
        sa.Column("banned_flag", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text(NOW_DEFAULT), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_login", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("role IN ('player', 'admin')", name="users_role_check"),
        sa.PrimaryKeyConstraint("user_id"),
        sa.UniqueConstraint("email", name="users_email_key"),
        sa.UniqueConstraint("pseudo", name="users_pseudo_key"),
    )

    # MODULES
    op.create_table(
        "modules",
        sa.Column("module_id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("cursus_year", sa.SmallInteger(), nullable=False),
        sa.Column("image_url", sa.String(255), nullable=True),
        sa.Column("by_default_flag", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text(NOW_DEFAULT), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_by", sa.Integer(), nullable=True),
        sa.Column("last_modified_by", sa.Integer(), nullable=True),
        sa.CheckConstraint("cursus_year BETWEEN 1 AND 3", name="modules_cursus_year_check"),
        sa.ForeignKeyConstraint(["created_by"], [USERS_USER_ID], ondelete=SET_NULL),
        sa.ForeignKeyConstraint(["last_modified_by"], [USERS_USER_ID], ondelete=SET_NULL),
        sa.PrimaryKeyConstraint("module_id"),
    )

    # USER PROFILES
    op.create_table(
        "user_profiles",
        sa.Column("user_profile_id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("avatar_url", sa.String(255), nullable=True),
        sa.Column("totem_animal", sa.String(50), nullable=True),
        sa.Column("totem_object", sa.String(50), nullable=True),
        sa.Column("totem_city", sa.String(50), nullable=True),
        sa.Column("totem_dish", sa.String(50), nullable=True),
        sa.Column("totem_monument", sa.String(50), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text(NOW_DEFAULT), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["user_id"], [USERS_USER_ID], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_profile_id"),
        sa.UniqueConstraint("user_id", name="user_profiles_user_id_key"),
    )

    # USER SETTINGS
    op.create_table(
        "user_settings",
        sa.Column("user_setting_id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("control_scheme", sa.String(20), server_default=sa.text("'arrows'"), nullable=False),
        sa.Column("colorblind_flag", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text(NOW_DEFAULT), nullable=False),
        sa.CheckConstraint(
            "control_scheme IN ('arrows', 'letters', 'zqsd')",
            name="user_settings_control_scheme_check",
        ),
        sa.ForeignKeyConstraint(["user_id"], [USERS_USER_ID], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_setting_id"),
        sa.UniqueConstraint("user_id", name="user_settings_user_id_key"),
    )

    # USER STATS
    op.create_table(
        "user_stats",
        sa.Column("user_stat_id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("stat_key", sa.String(50), nullable=False),
        sa.Column("stat_value", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text(NOW_DEFAULT), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], [USERS_USER_ID], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_stat_id"),
        sa.UniqueConstraint("user_id", "stat_key", name="user_stats_user_id_stat_key_key"),
    )

    # GAMES
    op.create_table(
        "games",
        sa.Column("game_id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("module_id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(50), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("data", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("difficulty", sa.String(20), server_default=sa.text("'easy'"), nullable=False),
        sa.Column("config", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("multiplayer_flag", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("min_players", sa.SmallInteger(), server_default=sa.text("1"), nullable=False),
        sa.Column("max_players", sa.SmallInteger(), server_default=sa.text("1"), nullable=False),
        sa.Column("active_flag", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text(NOW_DEFAULT), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_by", sa.Integer(), nullable=True),
        sa.Column("last_modified_by", sa.Integer(), nullable=True),
        sa.CheckConstraint("difficulty IN ('easy', 'medium', 'hard')", name="games_difficulty_check"),
        sa.CheckConstraint("min_players BETWEEN 1 AND 4", name="games_min_players_check"),
        sa.CheckConstraint("max_players BETWEEN 1 AND 4", name="games_max_players_check"),
        sa.CheckConstraint("min_players <= max_players", name="games_check"),
        sa.ForeignKeyConstraint(["created_by"], [USERS_USER_ID], ondelete=SET_NULL),
        sa.ForeignKeyConstraint(["last_modified_by"], [USERS_USER_ID], ondelete=SET_NULL),
        sa.ForeignKeyConstraint(["module_id"], ["modules.module_id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("game_id"),
    )

    # USERS MODULES
    op.create_table(
        "users_modules",
        sa.Column("user_module_id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("module_id", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(20), server_default=sa.text("'in_progress'"), nullable=False),
        sa.Column("attempts", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("best_score", sa.Integer(), nullable=True),
        sa.Column("best_time", sa.Integer(), nullable=True),
        sa.Column("date_completion", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "status IN ('locked', 'in_progress', 'completed')",
            name="users_modules_status_check",
        ),
        sa.ForeignKeyConstraint(["module_id"], ["modules.module_id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], [USERS_USER_ID], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_module_id"),
        sa.UniqueConstraint("user_id", "module_id", name="users_modules_user_id_module_id_key"),
    )

    # ACHIEVEMENTS
    op.create_table(
        "achievements",
        sa.Column("achievement_id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("game_id", sa.Integer(), nullable=True),
        sa.Column("unlock_condition", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("icon_url", sa.String(255), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text(NOW_DEFAULT), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_by", sa.Integer(), nullable=True),
        sa.Column("last_modified_by", sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(["created_by"], [USERS_USER_ID], ondelete=SET_NULL),
        sa.ForeignKeyConstraint(["game_id"], [GAMES_GAME_ID], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["last_modified_by"], [USERS_USER_ID], ondelete=SET_NULL),
        sa.PrimaryKeyConstraint("achievement_id"),
    )

    # SESSIONS
    op.create_table(
        "sessions",
        sa.Column("session_id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("host_id", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(20), server_default=sa.text("'waiting'"), nullable=False),
        sa.Column("current_game_id", sa.Integer(), nullable=True),
        sa.Column("invite_code", sa.String(25), nullable=False),
        sa.Column("max_players", sa.SmallInteger(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text(NOW_DEFAULT), nullable=False),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "status IN ('waiting', 'in_progress', 'finished')",
            name="sessions_status_check",
        ),
        sa.CheckConstraint("max_players BETWEEN 1 AND 4", name="sessions_max_players_check"),
        sa.ForeignKeyConstraint(["current_game_id"], [GAMES_GAME_ID], ondelete=SET_NULL),
        sa.ForeignKeyConstraint(["host_id"], [USERS_USER_ID], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("session_id"),
        sa.UniqueConstraint("invite_code", name="sessions_invite_code_key"),
    )

    # MOVES
    op.create_table(
        "moves",
        sa.Column("move_id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("session_id", sa.Integer(), nullable=False),
        sa.Column("game_id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("move_data", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text(NOW_DEFAULT), nullable=False),
        sa.ForeignKeyConstraint(["game_id"], [GAMES_GAME_ID], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["session_id"], [SESSIONS_SESSION_ID], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], [USERS_USER_ID], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("move_id"),
    )

    # NOTIFICATIONS
    op.create_table(
        "notifications",
        sa.Column("notification_id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("sender_id", sa.Integer(), nullable=True),
        sa.Column("session_id", sa.Integer(), nullable=True),
        sa.Column("type", sa.String(50), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text(NOW_DEFAULT), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["sender_id"], [USERS_USER_ID], ondelete=SET_NULL),
        sa.ForeignKeyConstraint(["session_id"], [SESSIONS_SESSION_ID], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], [USERS_USER_ID], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("notification_id"),
    )

    # SCORES
    op.create_table(
        "scores",
        sa.Column("score_id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("game_id", sa.Integer(), nullable=False),
        sa.Column("session_id", sa.Integer(), nullable=False),
        sa.Column("score", sa.Integer(), nullable=False),
        sa.Column("time", sa.Integer(), nullable=False),
        sa.Column("winner_flag", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text(NOW_DEFAULT), nullable=False),
        sa.ForeignKeyConstraint(["game_id"], [GAMES_GAME_ID], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["session_id"], [SESSIONS_SESSION_ID], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], [USERS_USER_ID], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("score_id"),
    )

    # SESSIONS USERS
    op.create_table(
        "sessions_users",
        sa.Column("session_user_id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("session_id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("role", sa.String(20), server_default=sa.text("'player'"), nullable=False),
        sa.Column("ready_flag", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("connected_flag", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("joined_at", sa.DateTime(timezone=True), server_default=sa.text(NOW_DEFAULT), nullable=False),
        sa.Column("left_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("role IN ('host', 'player')", name="sessions_users_role_check"),
        sa.ForeignKeyConstraint(["session_id"], [SESSIONS_SESSION_ID], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], [USERS_USER_ID], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("session_user_id"),
        sa.UniqueConstraint("session_id", "user_id", name="sessions_users_session_id_user_id_key"),
    )

    # USERS ACHIEVEMENTS
    op.create_table(
        "users_achievements",
        sa.Column("user_achievement_id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("achievement_id", sa.Integer(), nullable=False),
        sa.Column("unlocked_at", sa.DateTime(timezone=True), server_default=sa.text(NOW_DEFAULT), nullable=False),
        sa.ForeignKeyConstraint(["achievement_id"], ["achievements.achievement_id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], [USERS_USER_ID], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_achievement_id"),
        sa.UniqueConstraint("user_id", "achievement_id", name="users_achievements_user_id_achievement_id_key"),
    )

    # INDEXES
    op.create_index("index_moves_session", "moves", ["session_id"], unique=False)
    op.create_index("index_moves_user_game", "moves", ["user_id", "game_id"], unique=False)
    op.create_index("index_scores_game", "scores", ["game_id", sa.text("score DESC")], unique=False)
    op.create_index("index_scores_user_game", "scores", ["user_id", "game_id", sa.text("score DESC")], unique=False)
    op.create_index("idx_notifications_user", "notifications", ["user_id", sa.text("created_at DESC")], unique=False)


def downgrade() -> None:

    # INDEXES
    op.drop_index("idx_notifications_user", table_name="notifications")
    op.drop_index("index_scores_user_game", table_name="scores")
    op.drop_index("index_scores_game", table_name="scores")
    op.drop_index("index_moves_user_game", table_name="moves")
    op.drop_index("index_moves_session", table_name="moves")

    # TABLES
    op.drop_table("users_achievements")
    op.drop_table("sessions_users")
    op.drop_table("scores")
    op.drop_table("notifications")
    op.drop_table("moves")
    op.drop_table("sessions")
    op.drop_table("achievements")
    op.drop_table("users_modules")
    op.drop_table("games")
    op.drop_table("user_stats")
    op.drop_table("user_settings")
    op.drop_table("user_profiles")
    op.drop_table("modules")
    op.drop_table("users")
