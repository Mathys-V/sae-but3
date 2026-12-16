from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import relationship

from database import Base


class SessionGame(Base):
    __tablename__ = "sessions"

    session_id = Column(Integer, primary_key=True, autoincrement=True)
    host_id = Column(Integer, ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False)
    status = Column(String(20), nullable=False, default="waiting", server_default="waiting")
    current_game_id = Column(Integer, ForeignKey("games.game_id", ondelete="SET NULL"), nullable=True)
    invite_code = Column(String(25), nullable=False, unique=True)
    settings = Column(JSONB, nullable=True)
    max_players = Column(SmallInteger, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    ended_at = Column(DateTime(timezone=True), nullable=True)

    game = relationship("Game")
    users = relationship("SessionUser", back_populates="session", cascade="all, delete-orphan")

    __table_args__ = (
        CheckConstraint(
            "status IN ('waiting', 'in_progress', 'finished')",
            name="sessions_status_check"
        ),
        CheckConstraint(
            "max_players BETWEEN 1 AND 4",
            name="sessions_max_players_check"
        ),
    )


class SessionUser(Base):
    __tablename__ = "sessions_users"

    session_user_id = Column(Integer, primary_key=True, autoincrement=True)
    session_id = Column(Integer, ForeignKey("sessions.session_id", ondelete="CASCADE"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False)
    role = Column(String(20), nullable=False, default="player", server_default="player")
    ready_flag = Column(Boolean, nullable=False, default=False, server_default="false")
    connected_flag = Column(Boolean, nullable=False, default=True, server_default="true")
    joined_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    left_at = Column(DateTime(timezone=True), nullable=True)

    session = relationship("SessionGame", back_populates="users")

    __table_args__ = (
        UniqueConstraint("session_id", "user_id", name="sessions_users_session_id_user_id_key"),
        CheckConstraint(
            "role IN ('host', 'player')",
            name="sessions_users_role_check"
        ),
    )


class Move(Base):
    __tablename__ = "moves"

    move_id = Column(Integer, primary_key=True, autoincrement=True)
    session_id = Column(Integer, ForeignKey("sessions.session_id", ondelete="CASCADE"), nullable=False)
    game_id = Column(Integer, ForeignKey("games.game_id", ondelete="CASCADE"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False)
    move_data = Column(JSONB, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    __table_args__ = (
        Index("index_moves_session", "session_id"),
        Index("index_moves_user_game", "user_id", "game_id"),
    )


class Score(Base):
    __tablename__ = "scores"

    score_id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(Integer, ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False)
    game_id = Column(Integer, ForeignKey("games.game_id", ondelete="CASCADE"), nullable=False)
    session_id = Column(Integer, ForeignKey("sessions.session_id", ondelete="CASCADE"), nullable=False)
    score = Column(Integer, nullable=False)
    time = Column(Integer, nullable=False)
    winner_flag = Column(Boolean, nullable=False, default=False, server_default="false")
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    game = relationship("Game")

    __table_args__ = (
        Index("index_scores_game", "game_id", score.desc()),
        Index("index_scores_user_game", "user_id", "game_id", score.desc()),
    )
