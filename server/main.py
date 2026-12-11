import os

import socketio
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import inspect, text

from database import SessionLocal, engine
from models.games import Game
from models.progression import Module, UserGameProgress
from routers import admin, auth, gameplay, leaderboard, sessions
from socket_handlers import register_socket_handlers

# NOUVEAU : Import de nos fichiers de routes

_CORE_PLAYABLE_GAMES = [
    {
        "slug": "tutoriel",
        "module_name": "Tutoriel EvilJV",
        "module_desc": "Prise en main d'Evil MesCoursJV et règles du jeu",
        "cursus_year": 1,
        "module_img": "/assets/icons/book.png",
        "game_name": "Tutoriel EvilJV",
        "game_desc": "Tutoriel interactif pour maîtriser les mécaniques d'Evil MesCoursJV.",
        "difficulty": "easy",
        "multiplayer_flag": False,
        "max_players": 1,
        "data": {"steps": [{"id": 1, "title": "Bienvenue"}]},
        "config": {"time_limit": 120, "max_possible": 100},
    },
    {
        "slug": "casino",
        "module_name": "R1.06 : Mathématiques discrètes",
        "module_desc": "Probabilités, logique et combinatoire",
        "cursus_year": 1,
        "module_img": "/assets/treasurebg.jpg",
        "game_name": "Casino Mathématique (R1.06)",
        "game_desc": "Bandit manchot et défis de calculs de probabilités.",
        "difficulty": "medium",
        "multiplayer_flag": False,
        "max_players": 1,
        "data": {"reels": 3, "symbols": ["7", "BAR", "CHERRY", "COIN", "SKULL"]},
        "config": {"initial_coins": 100, "cost_per_spin": 10, "max_possible": 2000},
    },
    {
        "slug": "blackjack",
        "module_name": "R1.06 : Mathématiques discrètes",
        "module_desc": "Probabilités, logique et combinatoire",
        "cursus_year": 1,
        "module_img": "/assets/treasurebg.jpg",
        "game_name": "Blackjack Multijoueur (R1.06)",
        "game_desc": "Affrontez la banque à plusieurs : mises simultanées, tours individuels et mains visibles.",
        "difficulty": "medium",
        "multiplayer_flag": True,
        "max_players": 4,
        "data": {"decks": 6, "min_bet": 2, "starting_bankroll": 500, "max_players": 4},
        "config": {"dealer_stands_soft_17": True, "blackjack_payout": "3:2", "max_possible": 5000},
    },
    {
        "slug": "ihm-clash",
        "module_name": "R3.01 : Développement Web",
        "module_desc": "Conception web, responsive design, ergonomie et accessibilité",
        "cursus_year": 2,
        "module_img": "/assets/modules/but2.png",
        "game_name": "L'Oeil Critique (R3.01)",
        "game_desc": "Comparez 2 interfaces web et identifiez la plus ergonomique.",
        "difficulty": "medium",
        "multiplayer_flag": True,
        "max_players": 4,
        "data": {"topics": ["responsive", "wcag", "forms", "ergonomics"], "rounds": 20},
        "config": {"time_limit_sec": 15, "points_per_correct": 100, "streak_bonus": 25},
    },
    {
        "slug": "plongee",
        "module_name": "R5.A.06 : Programmation multimédia",
        "module_desc": "Moteur Kaplay, animations de sprites et physique aquatique",
        "cursus_year": 3,
        "module_img": "/assets/plongee/env/backgrounds/surface_ocean_jour.png",
        "game_name": "L'Odyssée (R5.A.06)",
        "game_desc": "Exploration sous-marine périlleuse jusqu'au Boss Requin des abysses.",
        "difficulty": "hard",
        "multiplayer_flag": True,
        "max_players": 4,
        "data": {"zones": ["surface", "ocean_jour", "abysses"], "oxygen_max": 100},
        "config": {"oxygen_depletion_rate": 2.5, "max_possible": 1000},
    },
    {
        "slug": "boss-final",
        "module_name": "Projet final",
        "module_desc": "Épreuve finale de synthèse : affrontez Le Doyen 404 pour obtenir le diplôme",
        "cursus_year": 3,
        "module_img": "/assets/ui/games/icon_boss_final.png",
        "game_name": "Boss Final — Le Doyen 404",
        "game_desc": "Combat multi-phases mêlant Blackjack, Audit IHM, Amphi inondé et Duel 2D.",
        "difficulty": "hard",
        "multiplayer_flag": True,
        "max_players": 4,
        "data": {"phases": ["casino", "ihm", "odyssee", "doyen-2d"], "boss_hp": 1000},
        "config": {"max_possible": 4000},
    },
]


def _seed_or_upgrade_core_game(db, entry: dict) -> bool:
    existing = gameplay.find_game_by_identifier(db, entry["slug"])
    if existing is not None:
        if entry["multiplayer_flag"] and (
            not existing.multiplayer_flag or existing.max_players < entry["max_players"]
        ):
            existing.multiplayer_flag = True
            existing.max_players = entry["max_players"]
            return True
        return False

    mod = db.query(Module).filter(Module.name == entry["module_name"]).first()
    if mod is None:
        mod = Module(
            name=entry["module_name"],
            description=entry["module_desc"],
            cursus_year=entry["cursus_year"],
            image_url=entry["module_img"],
            by_default_flag=True,
        )
        db.add(mod)
        db.flush()
    db.add(
        Game(
            module_id=mod.module_id,
            name=entry["game_name"],
            description=entry["game_desc"],
            data=entry["data"],
            difficulty=entry["difficulty"],
            config=entry["config"],
            multiplayer_flag=entry["multiplayer_flag"],
            min_players=1,
            max_players=entry["max_players"],
            active_flag=True,
        )
    )
    print(f"[DB] Jeu manquant ajouté automatiquement : {entry['game_name']}")
    return True


def _ensure_core_games_seeded(table_names: set[str]) -> None:
    """Garantit la présence des jeux jouables dans une base existante (idempotent)."""
    if "modules" not in table_names or "games" not in table_names:
        return
    db = SessionLocal()
    try:
        changed = False
        for entry in _CORE_PLAYABLE_GAMES:
            if _seed_or_upgrade_core_game(db, entry):
                changed = True
        if changed:
            db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[DB] Auto-seed jeux jouables ignoré : {exc}")
    finally:
        db.close()


def _ensure_sessions_settings_column(inspector, table_names: set[str]) -> None:
    if "sessions" not in table_names:
        return
    session_cols = {col["name"] for col in inspector.get_columns("sessions")}
    if "settings" in session_cols:
        return
    col_type = "JSONB" if engine.dialect.name == "postgresql" else "JSON"
    with engine.begin() as conn:
        conn.execute(text(f"ALTER TABLE sessions ADD COLUMN settings {col_type}"))


def _ensure_users_active_session_column(inspector, table_names: set[str]) -> None:
    if "users" not in table_names:
        return
    user_cols = {col["name"] for col in inspector.get_columns("users")}
    if "active_session_token" in user_cols:
        return
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE users ADD COLUMN active_session_token VARCHAR(64)"))


def _ensure_user_settings_schema() -> None:
    """Ajoute les colonnes manquantes (keybindings_json, sessions.settings, custom scheme) et seed."""
    try:
        inspector = inspect(engine)
        table_names = set(inspector.get_table_names())
        if "user_settings" in table_names:
            columns = {col["name"] for col in inspector.get_columns("user_settings")}
            if "keybindings_json" not in columns:
                with engine.begin() as conn:
                    conn.execute(text("ALTER TABLE user_settings ADD COLUMN keybindings_json TEXT"))
            if engine.dialect.name == "postgresql":
                with engine.begin() as conn:
                    conn.execute(
                        text(
                            "ALTER TABLE user_settings "
                            "DROP CONSTRAINT IF EXISTS user_settings_control_scheme_check"
                        )
                    )
                    conn.execute(
                        text(
                            "ALTER TABLE user_settings "
                            "ADD CONSTRAINT user_settings_control_scheme_check "
                            "CHECK (control_scheme IN ('arrows', 'letters', 'zqsd', 'custom'))"
                        )
                    )
        _ensure_sessions_settings_column(inspector, table_names)
        _ensure_users_active_session_column(inspector, table_names)
        if "users" in table_names and "user_game_progress" not in table_names:
            UserGameProgress.__table__.create(bind=engine, checkfirst=True)
        _ensure_core_games_seeded(table_names)
    except Exception as exc:
        print(f"[DB] Vérification schéma auto-migré ignorée : {exc}")


_ensure_user_settings_schema()

# 1. Initialisation de l'application FastAPI
app = FastAPI(
    title="Evil MesCoursJV API", 
    description="API REST et Serveur Temps Réel pour le jeu"
)

# 2. Configuration de CORS pour autoriser le client local, Docker et les VMs
_DEFAULT_CORS_ORIGINS = [
    "http://localhost:5173",
    "http://localhost",
    "http://localhost:80",
    "https://evil-mescours.test",
]
_env_cors = os.getenv("CORS_ORIGINS", "")
origins = (
    [o.strip() for o in _env_cors.split(",") if o.strip()]
    if _env_cors.strip()
    else _DEFAULT_CORS_ORIGINS
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# NOUVEAU : Inclusion de nos routes API dans l'application FastAPI
app.include_router(auth.router)
app.include_router(leaderboard.router)
app.include_router(admin.router)
app.include_router(gameplay.router)
app.include_router(sessions.router)

# 3. Initialisation du serveur Socket.IO (Mode Asynchrone)
# On autorise également le port 5173 pour les WebSockets
sio = socketio.AsyncServer(async_mode='asgi', cors_allowed_origins="*") #permet a nginx de se connecter
register_socket_handlers(sio)

# 4. Fusion de FastAPI et Socket.IO dans une seule application ASGI
# C'est cette variable 'socket_app' que le serveur Uvicorn va lancer
socket_app = socketio.ASGIApp(sio, other_asgi_app=app)

# --- ÉVÉNEMENTS SOCKET.IO ---

""" Plus besoin car définit dans socket_handlers.py
@sio.event
async def connect(sid, environ):
    print(f"[Socket.IO] Nouveau joueur connecté. ID de session : {sid}")
    # On envoie un message de bienvenue au joueur qui vient de se connecter
    await sio.emit('server_message', {'data': 'Connexion au serveur Evil MesCours établie.'}, to=sid)

@sio.event
async def disconnect(sid):
    print(f"[Socket.IO] Joueur déconnecté. ID de session : {sid}") 
"""

# --- ROUTES FASTAPI (HTTP Classique) ---

@app.get("/")
async def root():
    return {"status": "ok", "message": "Le serveur FastAPI et Socket.IO est opérationnel."}