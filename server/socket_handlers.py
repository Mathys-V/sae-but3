
import socketio

from database import SessionLocal
from models.user import User
from security import decode_access_token


def register_socket_handlers(sio: socketio.AsyncServer) -> None:

    @sio.event
    async def connect(sid, environ, auth=None):
        """Authentifie le joueur lors de sa connexion Socket.IO."""

        # Récupération du JWT envoyé par React
        token = auth.get("token") if isinstance(auth, dict) else None

        if not isinstance(token, str) or not token:
            print("[Socket.IO] Connexion refusée : token manquant.")
            return False

        # Vérification du JWT
        payload = decode_access_token(token)

        if not payload:
            print("[Socket.IO] Connexion refusée : token invalide.")
            return False

        try:
            user_id = int(payload.get("sub"))
        except (ValueError, TypeError):
            print("[Socket.IO] Connexion refusée : identifiant invalide.")
            return False

        # Vérification de l'utilisateur dans PostgreSQL
        db = SessionLocal()

        try:
            user = db.query(User).filter(
                User.user_id == user_id
            ).first()

            if not user or user.banned_flag:
                print("[Socket.IO] Connexion refusée : utilisateur inconnu ou banni.")
                return False

            identity = {
                "user_id": user.user_id,
                "pseudo": user.pseudo,
                "role": user.role,
            }

        finally:
            db.close()

        # Conservation de l'identité côté serveur
        await sio.save_session(sid, identity)

        print(
            f"[Socket.IO] Joueur authentifié : "
            f"{identity['pseudo']} (ID : {identity['user_id']})"
        )

        await sio.emit(
            "server_message",
            {"data": "Connexion authentifiée au serveur Evil MesCours."},
            to=sid
        )

    @sio.event
    async def disconnect(sid, *args):
        """Signale la déconnexion d'un joueur."""

        try:
            identity = await sio.get_session(sid)
        except KeyError:
            identity = {}

        print(
            f"[Socket.IO] Déconnexion : "
            f"{identity.get('pseudo', 'joueur inconnu')}"
        )
