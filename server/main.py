import socketio
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import inspect, text

from database import engine
from models.progression import UserGameProgress

# NOUVEAU : Import de nos fichiers de routes
from routers import admin, auth, gameplay, leaderboard


def _ensure_user_settings_schema() -> None:
    """Ajoute la colonne keybindings_json et la table user_game_progress de façon idempotente."""
    try:
        inspector = inspect(engine)
        table_names = set(inspector.get_table_names())
        if "user_settings" in table_names:
            columns = {col["name"] for col in inspector.get_columns("user_settings")}
            if "keybindings_json" not in columns:
                with engine.begin() as conn:
                    conn.execute(text("ALTER TABLE user_settings ADD COLUMN keybindings_json TEXT"))
        if "users" in table_names and "user_game_progress" not in table_names:
            UserGameProgress.__table__.create(bind=engine, checkfirst=True)
    except Exception as exc:
        print(f"[DB] Vérification schéma auto-migré ignorée : {exc}")


_ensure_user_settings_schema()

# 1. Initialisation de l'application FastAPI
app = FastAPI(
    title="Evil MesCoursJV API", 
    description="API REST et Serveur Temps Réel pour le jeu"
)

# 2. Configuration de CORS pour autoriser le client React local
# Vite tourne par défaut sur le port 5173
origins = [
    "http://localhost:5173",
    "http://localhost", 
    "http://localhost:80" #Nginx (port 80)
]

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

# 3. Initialisation du serveur Socket.IO (Mode Asynchrone)
# On autorise également le port 5173 pour les WebSockets
sio = socketio.AsyncServer(async_mode='asgi', cors_allowed_origins="*") #permet a nginx de se connecter

# 4. Fusion de FastAPI et Socket.IO dans une seule application ASGI
# C'est cette variable 'socket_app' que le serveur Uvicorn va lancer
socket_app = socketio.ASGIApp(sio, other_asgi_app=app)

# --- ÉVÉNEMENTS SOCKET.IO ---

@sio.event
async def connect(sid, environ):
    print(f"[Socket.IO] Nouveau joueur connecté. ID de session : {sid}")
    # On envoie un message de bienvenue au joueur qui vient de se connecter
    await sio.emit('server_message', {'data': 'Connexion au serveur Evil MesCours établie.'}, to=sid)

@sio.event
async def disconnect(sid):
    print(f"[Socket.IO] Joueur déconnecté. ID de session : {sid}")

# --- ROUTES FASTAPI (HTTP Classique) ---

@app.get("/")
async def root():
    return {"status": "ok", "message": "Le serveur FastAPI et Socket.IO est opérationnel."}