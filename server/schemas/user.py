import re
from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field, field_validator

EMAIL_REGEX = re.compile(r"^[\w\.-]+@[\w\.-]+\.[a-zA-Z0-9]{2,}$")
PSEUDO_REGEX = re.compile(r"^[a-zA-Z0-9_\-\.]{3,50}$")


class UserRegister(BaseModel):
    pseudo: str = Field(..., min_length=3, max_length=50, description="Le pseudo choisi par le joueur")
    email: str = Field(..., max_length=255, description="L'adresse email du joueur")
    password: str = Field(..., min_length=6, description="Le mot de passe (min 6 caractères)")

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: str) -> str:
        clean = v.strip().lower()
        if not EMAIL_REGEX.match(clean):
            raise ValueError("Format d'adresse email invalide")
        return clean

    @field_validator("pseudo")
    @classmethod
    def validate_pseudo(cls, v: str) -> str:
        clean = v.strip()
        if not PSEUDO_REGEX.match(clean):
            raise ValueError("Le pseudo ne peut contenir que des lettres, chiffres, tirets et underscores")
        return clean


# Pour la compatibilité ascendante avec l'ancien schéma UserCreate
UserCreate = UserRegister


class UserLogin(BaseModel):
    # Supporte soit pseudo soit email dans l'identifiant
    pseudo: str = Field(..., description="Pseudo ou email du joueur")
    password: str = Field(..., description="Mot de passe")


class PseudoUpdate(BaseModel):
    pseudo: str = Field(..., min_length=3, max_length=50)

    @field_validator("pseudo")
    @classmethod
    def validate_pseudo(cls, value: str) -> str:
        clean = value.strip()
        if not 3 <= len(clean) <= 50 or not PSEUDO_REGEX.fullmatch(clean):
            raise ValueError(
                "Le pseudo ne peut contenir que des lettres, chiffres, points, tirets et underscores."
            )
        return clean


class UserResponse(BaseModel):
    user_id: int
    pseudo: str
    email: str
    role: str
    banned_flag: bool
    avatar: str | None = None
    created_at: datetime | None = None
    last_login: datetime | None = None
    message: str | None = None

    class Config:
        from_attributes = True


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user_id: int
    pseudo: str
    email: str
    role: str
    avatar: str = "Icon1"


class AvatarUpdate(BaseModel):
    avatar: str = Field(
        ...,
        pattern=r"^Icon(?:[1-9]|[1-3][0-9]|4[0-8])$",
        description="Identifiant d'un avatar disponible",
    )


class BanUserRequest(BaseModel):
    banned: bool
    reason: str | None = None


class ChangeRoleRequest(BaseModel):
    role: str = Field(..., pattern="^(player|admin)$", description="Nouveau rôle : 'player' ou 'admin'")


class UserListResponse(BaseModel):
    total: int
    users: list[UserResponse]


class UserSettingsUpdate(BaseModel):
    control_scheme: str | None = Field(default=None, max_length=20)
    colorblind_flag: bool | None = None
    keybindings: dict[str, Any] | None = None


class UserSettingsResponse(BaseModel):
    control_scheme: str = "arrows"
    colorblind_flag: bool = False
    keybindings: dict[str, Any] | None = None


class UserProfileUpdate(BaseModel):
    totem_animal: str | None = Field(default=None, max_length=50)
    totem_object: str | None = Field(default=None, max_length=50)
    totem_city: str | None = Field(default=None, max_length=50)
    totem_dish: str | None = Field(default=None, max_length=50)
    totem_monument: str | None = Field(default=None, max_length=50)

    @field_validator(
        "totem_animal",
        "totem_object",
        "totem_city",
        "totem_dish",
        "totem_monument",
    )
    @classmethod
    def clean_totem_answer(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return value.strip() or None


class UserProfileResponse(BaseModel):
    model_config = {"from_attributes": True}

    totem_animal: str | None = None
    totem_object: str | None = None
    totem_city: str | None = None
    totem_dish: str | None = None
    totem_monument: str | None = None
