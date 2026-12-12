import json
import re
import uuid
from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from database import get_db
from models.shop import ShopItem, UserItem
from models.user import User, UserProfile, UserSetting
from schemas.user import (
    AvatarUpdate,
    PseudoUpdate,
    TokenResponse,
    UserLogin,
    UserProfileResponse,
    UserProfileUpdate,
    UserRegister,
    UserResponse,
    UserSettingsResponse,
    UserSettingsUpdate,
)
from security import (
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)

router = APIRouter(prefix="/api/auth", tags=["Authentification"])
_AVATAR_URL_PATTERN = re.compile(
    r"^/assets/ui/Barre-de-Navigation/Icones_profil/(Icon(?:[1-9]|[1-3]\d|4[0-8]))\.png$"
)


def _get_user_avatar(user: User) -> str:
    profile = user.profile
    match = _AVATAR_URL_PATTERN.fullmatch(profile.avatar_url or "") if profile else None
    if match:
        return match.group(1)
    return "Icon48" if user.role == "admin" else "Icon1"


@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    responses={
        400: {"description": "Pseudo ou email déjà utilisé."},
    },
)
def register(user_in: UserRegister, db: Session = Depends(get_db)):
    """Inscrit un nouvel utilisateur et initialise ses paramètres par défaut."""
    # Vérification d'unicité du pseudo
    existing_pseudo = db.query(User).filter(User.pseudo == user_in.pseudo).first()
    if existing_pseudo:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ce pseudo est déjà utilisé."
        )

    # Vérification d'unicité de l'email
    existing_email = db.query(User).filter(User.email == user_in.email).first()
    if existing_email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cette adresse email est déjà enregistrée."
        )

    # Hachage sécurisé du mot de passe avec Bcrypt
    hashed_pwd = hash_password(user_in.password)

    # Création de l'utilisateur
    new_user = User(
        pseudo=user_in.pseudo,
        email=user_in.email,
        password_hash=hashed_pwd,
        role="player",
        banned_flag=False,
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    # Initialisation automatique des préférences par défaut (user_settings)
    default_settings = UserSetting(
        user_id=new_user.user_id,
        control_scheme="arrows",
        colorblind_flag=False,
    )
    db.add(default_settings)
    db.commit()

    return UserResponse(
        user_id=new_user.user_id,
        pseudo=new_user.pseudo,
        email=new_user.email,
        role=new_user.role,
        banned_flag=new_user.banned_flag,
        created_at=new_user.created_at,
        last_login=new_user.last_login,
        message="Compte créé avec succès ! Vous pouvez maintenant vous connecter.",
    )


@router.post(
    "/login",
    response_model=TokenResponse,
    responses={
        401: {"description": "Identifiants incorrects."},
        403: {"description": "Compte banni."},
    },
)
def login(credentials: UserLogin, db: Session = Depends(get_db)):
    """Authentifie un utilisateur (pseudo ou email) et délivre un jeton JWT."""
    user = (
        db.query(User)
        .filter(or_(User.pseudo == credentials.pseudo, User.email == credentials.pseudo.lower()))
        .first()
    )

    if not user or not verify_password(credentials.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Identifiants incorrects."
        )

    # Vérification du statut de bannissement
    if user.banned_flag:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Votre compte a été banni par l'administration."
        )

    # Mise à jour de la date de dernière connexion et du jeton de session unique
    session_jti = uuid.uuid4().hex
    user.last_login = datetime.now(timezone.utc)
    user.active_session_token = session_jti
    db.commit()

    from socket_handlers import notify_force_logout_from_rest
    notify_force_logout_from_rest(user.user_id, session_jti)

    # Génération du JWT
    token_payload = {
        "sub": str(user.user_id),
        "pseudo": user.pseudo,
        "role": user.role,
        "jti": session_jti,
    }
    token = create_access_token(token_payload)

    return TokenResponse(
        access_token=token,
        token_type="bearer",
        user_id=user.user_id,
        pseudo=user.pseudo,
        email=user.email,
        role=user.role,
        avatar=_get_user_avatar(user),
    )


@router.post("/logout")
def logout(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Invalide la session active de l'utilisateur courant."""
    current_user.active_session_token = f"revoked-{uuid.uuid4().hex[:16]}"
    db.commit()
    return {"success": True, "message": "Déconnexion effectuée."}


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    """Renvoie le profil de l'utilisateur actuellement connecté."""
    return UserResponse(
        user_id=current_user.user_id,
        pseudo=current_user.pseudo,
        email=current_user.email,
        role=current_user.role,
        banned_flag=current_user.banned_flag,
        avatar=_get_user_avatar(current_user),
        created_at=current_user.created_at,
        last_login=current_user.last_login,
        message="Utilisateur authentifié",
    )


@router.patch("/me/pseudo", response_model=PseudoUpdate)
def update_pseudo(
    payload: PseudoUpdate,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Session = Depends(get_db),
):
    """Met à jour le pseudo du compte authentifié."""
    existing = (
        db.query(User)
        .filter(User.pseudo == payload.pseudo, User.user_id != current_user.user_id)
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ce pseudo est déjà utilisé.",
        )

    current_user.pseudo = payload.pseudo
    db.commit()
    db.refresh(current_user)
    return PseudoUpdate(pseudo=current_user.pseudo)



@router.patch("/me/avatar", response_model=AvatarUpdate)
def update_avatar(
    payload: AvatarUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Enregistre l'avatar choisi après vérification de sa possession."""

    # Les six premiers avatars sont gratuits.
    free_avatars = {f"Icon{i}" for i in range(1, 7)}

    # Les administrateurs peuvent choisir tous les avatars.
    if current_user.role != "admin" and payload.avatar not in free_avatars:
        owned_avatar = (
            db.query(UserItem)
            .join(ShopItem, UserItem.item_id == ShopItem.item_id)
            .filter(
                UserItem.user_id == current_user.user_id,
                ShopItem.name == payload.avatar,
                ShopItem.type == "avatar",
            )
            .first()
        )

        if owned_avatar is None:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Tu dois acheter cet avatar avant de pouvoir l'utiliser.",
            )

    profile = (
        db.query(UserProfile)
        .filter_by(user_id=current_user.user_id)
        .first()
    )

    if profile is None:
        profile = UserProfile(user_id=current_user.user_id)
        db.add(profile)

    profile.avatar_url = (
        f"/assets/ui/Barre-de-Navigation/Icones_profil/{payload.avatar}.png"
    )

    db.commit()
    return payload


@router.get("/profile", response_model=UserProfileResponse)
def get_user_profile(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Renvoie les réponses au questionnaire de profil du compte connecté."""
    profile = db.query(UserProfile).filter_by(user_id=current_user.user_id).first()
    if profile is None:
        return UserProfileResponse()
    return profile


@router.put("/profile", response_model=UserProfileResponse)
def update_user_profile(
    payload: UserProfileUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Crée ou met à jour les réponses de profil du compte connecté."""
    profile = db.query(UserProfile).filter_by(user_id=current_user.user_id).first()
    if profile is None:
        profile = UserProfile(user_id=current_user.user_id)
        db.add(profile)

    profile.totem_animal = payload.totem_animal
    profile.totem_object = payload.totem_object
    profile.totem_city = payload.totem_city
    profile.totem_dish = payload.totem_dish
    profile.totem_monument = payload.totem_monument

    db.commit()
    db.refresh(profile)
    return profile


def _get_or_create_settings(db: Session, user_id: int) -> UserSetting:
    settings_row = db.query(UserSetting).filter(UserSetting.user_id == user_id).first()
    if settings_row is None:
        settings_row = UserSetting(
            user_id=user_id,
            control_scheme="custom",
            colorblind_flag=False,
        )
        db.add(settings_row)
        db.commit()
        db.refresh(settings_row)
    return settings_row


@router.get("/settings", response_model=UserSettingsResponse)
def get_user_settings(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Récupère les préférences (et touches clavier) enregistrées pour l'utilisateur."""
    settings_row = _get_or_create_settings(db, current_user.user_id)
    parsed_keys = None
    if settings_row.keybindings_json:
        try:
            parsed_keys = json.loads(settings_row.keybindings_json)
        except json.JSONDecodeError:
            parsed_keys = None
    return UserSettingsResponse(
        control_scheme=settings_row.control_scheme or "custom",
        colorblind_flag=bool(settings_row.colorblind_flag),
        keybindings=parsed_keys,
    )


@router.put("/settings", response_model=UserSettingsResponse)
def update_user_settings(
    payload: UserSettingsUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Enregistre durablement les touches clavier et préférences de l'utilisateur."""
    settings_row = _get_or_create_settings(db, current_user.user_id)

    if payload.control_scheme is not None:
        settings_row.control_scheme = payload.control_scheme
    if payload.colorblind_flag is not None:
        settings_row.colorblind_flag = payload.colorblind_flag
    if payload.keybindings is not None:
        serialized = json.dumps(payload.keybindings, ensure_ascii=False)
        if len(serialized) > 16000:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Configuration des touches trop volumineuse.",
            )
        settings_row.keybindings_json = serialized

    db.commit()
    db.refresh(settings_row)

    parsed_keys = None
    if settings_row.keybindings_json:
        try:
            parsed_keys = json.loads(settings_row.keybindings_json)
        except json.JSONDecodeError:
            parsed_keys = None

    return UserSettingsResponse(
        control_scheme=settings_row.control_scheme or "custom",
        colorblind_flag=bool(settings_row.colorblind_flag),
        keybindings=parsed_keys,
    )
