from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    func,
)

from database import Base

USER_ID_REFERENCE = "users.user_id"


class UserCoins(Base):
    __tablename__ = "users_coins"

    user_coins_id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(
        Integer,
        ForeignKey(USER_ID_REFERENCE, name="fk_users_coins_user", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )
    coins = Column(Integer, nullable=False, default=0, server_default="0")
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), onupdate=func.now(), nullable=True)

    __table_args__ = (
        CheckConstraint("coins >= 0", name="users_coins_coins_check"),
    )


class CoinTransaction(Base):
    __tablename__ = "coin_transactions"

    transaction_id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(
        Integer,
        ForeignKey(USER_ID_REFERENCE, name="fk_coin_tr_user", ondelete="CASCADE"),
        nullable=False,
    )
    amount = Column(Integer, nullable=False)
    source = Column(String(30), nullable=False)
    reference_id = Column(Integer, nullable=True)
    description = Column(String(200), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    __table_args__ = (
        CheckConstraint("amount <> 0", name="coin_transactions_amount_check"),
        CheckConstraint(
            "source IN ('game_reward', 'shop_purchase', 'admin_grant')",
            name="coin_transactions_source_check",
        ),
        Index("idx_coin_tr_user", "user_id", "created_at"),
    )


class ShopItem(Base):
    __tablename__ = "shop_items"

    item_id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(60), nullable=False, unique=True)
    type = Column(String(30), nullable=False)
    price = Column(Integer, nullable=False)
    image_url = Column(String(255), nullable=False)
    description = Column(String(200), nullable=True)
    active_flag = Column(Boolean, nullable=False, default=True, server_default="true")
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), onupdate=func.now(), nullable=True)
    created_by = Column(Integer, ForeignKey(USER_ID_REFERENCE), name="fk_shop_items_creator", nullable=True)
    last_modified_by = Column(Integer, ForeignKey(USER_ID_REFERENCE), name="fk_shop_items_modifier", nullable=True)

    __table_args__ = (
        CheckConstraint("price > 0", name="shop_items_price_check"),
    )


class UserItem(Base):
    __tablename__ = "users_items"

    user_item_id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(
        Integer,
        ForeignKey(USER_ID_REFERENCE, name="fk_users_items_user", ondelete="CASCADE"),
        nullable=False,
    )
    item_id = Column(
        Integer,
        ForeignKey("shop_items.item_id", name="fk_users_items_item",),
        nullable=False,
    )
    acquired_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    __table_args__ = (
        UniqueConstraint("user_id", "item_id", name="uq_users_items"),
    )
