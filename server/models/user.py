from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    func,
)
from sqlalchemy.orm import relationship

from database import Base


class User(Base):
    __tablename__ = "users"

    user_id = Column(Integer, primary_key=True, autoincrement=True)
    pseudo = Column(String(50), nullable=False, index=True, unique=True)
    email = Column(String(255), nullable=False, index=True, unique=True)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(20), nullable=False, default="player", server_default="player")
    banned_flag = Column(Boolean, nullable=False, default=False, server_default="false")
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), onupdate=func.now(), nullable=True)
    last_login = Column(DateTime(timezone=True), nullable=True)
    active_session_token = Column(String(64), nullable=True)

    settings = relationship(
        "UserSetting",
        back_populates="user",
        uselist=False,
        cascade="all, delete-orphan"
    )

    profile = relationship(
        "UserProfile",
        back_populates="user",
        uselist=False,
        cascade="all, delete-orphan"
    )

    __table_args__ = (
        CheckConstraint(
            "role IN ('player', 'admin')",
            name="users_role_check"
        ),
    )


class UserSetting(Base):
    __tablename__ = "user_settings"

    user_setting_id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(
        Integer,
        ForeignKey("users.user_id", ondelete="CASCADE"),
        nullable=False,
        unique=True
    )
    control_scheme = Column(String(20), nullable=False, default="arrows", server_default="arrows")
    colorblind_flag = Column(Boolean, nullable=False, default=False, server_default="false")
    keybindings_json = Column(Text, nullable=True)
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False
    )

    user = relationship("User", back_populates="settings")

    __table_args__ = (
        CheckConstraint(
            "control_scheme IN ('arrows', 'letters', 'zqsd', 'custom')",
            name="user_settings_control_scheme_check"
        ),
    )


class UserProfile(Base):
    __tablename__ = "user_profiles"

    user_profile_id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(
        Integer,
        ForeignKey("users.user_id", ondelete="CASCADE"),
        nullable=False,
        unique=True
    )
    avatar_url = Column(String(255), nullable=True)
    totem_animal = Column(String(50), nullable=True)
    totem_object = Column(String(50), nullable=True)
    totem_city = Column(String(50), nullable=True)
    totem_dish = Column(String(50), nullable=True)
    totem_monument = Column(String(50), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), onupdate=func.now(), nullable=True)

    user = relationship("User", back_populates="profile")
