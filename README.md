# EvilJV — Plateforme de mini-jeux pédagogiques (SAÉ BUT3 S5)

**EvilJV** est une plateforme web ludique en style **pixel art RPG**, inspirée du parcours universitaire du **BUT Informatique**.  
Le joueur progresse année par année (**BUT 1 → BUT 2 → BUT 3 → Boss Final**) à travers cinq mini-jeux en solo et en multijoueur temps réel (2 à 4 joueurs), tout en gagnant des **Coins**, en débloquant des **avatars** et en enregistrant ses **scores** dans les classements.

---

## Fonctionnalités principales

### Mini-jeux & progression
| Étape | Mini-jeu | Modes | Principe |
|---|---|---|---|
| **Introduction** | **Tutoriel — Doyen 404** | Solo | Prise en main 2D interactive, dialogues guidés et micro-audit d'entrée. |
| **BUT 1** *(R1.06)* | **Casino des Probas & Blackjack** | Solo & Multi *(2–4)* | Machine à sous (solo) et table de Blackjack multijoueur avec banque arbitrée par le serveur. |
| **BUT 2** *(R3.01)* | **L'Œil Critique** *(IHM Clash)* | Solo & Multi *(2–4)* | Duel d'ergonomie sous chronomètre : comparer deux écrans, repérer les défauts et lire les explications. |
| **BUT 3** *(R5.A.06)* | **L'Odyssée** *(Plongée)* | Solo & Coop *(2–4)* | Survie et action 2D sous-marine en 3 zones, boutique d'équipement, résurrection SOS entre alliés et Boss Requin. |
| **Soutenance** | **Boss Final** | Solo & Coop *(2–4)* | Combat scénarisé en 4 phases pour décrocher le diplôme de BUT et une mention académique. |

### Plateforme & multijoueur
- **Salons multijoueur temps réel (2 à 4 joueurs)** : code d'invitation, statut *Prêt*, chat de salon, transfert d'hôte automatique en cas de déconnexion.
- **Profil & économie** : solde de **Coins** avec traçabilité des transactions, **48 avatars** à débloquer et équiper, succès, records personnels et classements.
- **Ergonomie & accessibilité** : commandes configurables (`ZQSD`, flèches ou personnalisées), contrôle audio global, mode optimisé PC.
- **Sécurité** : mots de passe hachés avec **bcrypt**, authentification **JWT**, **session unique par compte** (bloque les connexions simultanées sur deux machines) et validation stricte des entrées via **Pydantic**.

---

## Stack technique

- **Frontend (`client/`)** : React 19, Vite, Tailwind CSS, Kaplay.js *(moteur 2D)*, Zustand, React Router, Socket.IO Client.
- **Backend (`server/`)** : Python 3.11+, FastAPI, python-socketio *(ASGI / Uvicorn)*, Pydantic, SQLAlchemy, Alembic, bcrypt, PyJWT.
- **Base de données (`database/`)** : PostgreSQL 16 (schémas SQL, MCD/MPD, dictionnaire de données et scripts de seed).
- **Infrastructure** : Docker, Docker Compose, Nginx *(reverse proxy HTTP/HTTPS)*.
- **Qualité & CI** : GitHub Actions (ESLint, Ruff, tests unitaires & intégration), SonarQube Cloud, Pull Requests avec revues de code.

---

## Structure du dépôt

```text
sae-but3/
├── client/                  # Application frontend React + Vite + Kaplay.js
│   ├── public/assets/       # Sprites, sons, musiques et CREDITS.md
│   └── src/                 # Pages, composants, jeux, stores Zustand, services API/Socket
├── server/                  # API REST FastAPI + serveur temps réel Socket.IO
│   ├── alembic/             # Migrations de base de données
│   ├── models/              # Modèles SQLAlchemy
│   ├── routers/             # Endpoints REST (auth, gameplay, sessions, leaderboard, admin)
│   └── schemas/             # Schémas de validation Pydantic
├── database/                # Documentation BDD (MCD/MPD) & scripts SQL
├── nginx/                   # Configuration reverse proxy
├── docker-compose-vm1.yml   # Déploiement applicatif (client, server, nginx)
└── docker-compose-vm2.yml   # Déploiement base de données (PostgreSQL)
```

---

## Lancer le projet en local

### Prérequis
- **Node.js** 20+ et **npm**
- **Python** 3.11+
- **PostgreSQL** 16 *(ou Docker)*

### 1. Base de données
Démarrez une instance PostgreSQL locale (ou via Docker) et configurez la variable `DATABASE_URL` ainsi que `JWT_SECRET_KEY` dans votre fichier `.env` local *(non versionné)*.

### 2. Backend (`server/`)
```bash
cd server
python -m venv venv
# Windows : .\venv\Scripts\activate
# Linux/macOS : source venv/bin/activate
pip install -r requirements.txt
uvicorn main:socket_app --host 0.0.0.0 --port 8000 --reload
```

### 3. Frontend (`client/`)
```bash
cd client
npm install
npm run dev
```

L'application est ensuite accessible sur `http://localhost:5173`.

---

## Tests & qualité

```bash
# Frontend : lint, tests unitaires et build
cd client
npm run lint
npm test
npm run build

# Backend : lint (Ruff) et tests
cd server
ruff check .
python -m unittest test_sessions_multiplayer.py test_multiplayer_integration.py test_blackjack_multiplayer.py test_single_session.py -v
```

---

## Crédits & licences

L'ensemble des ressources graphiques et sonores tierces ainsi que leurs licences sont recensés dans [`client/public/assets/CREDITS.md`](client/public/assets/CREDITS.md) et consultables directement dans l'application (onglet **Crédits**).
