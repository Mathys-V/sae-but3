import { useState } from "react";
import Leaderboard from "../../../components/Leaderboard.jsx";
import { useAuthStore } from "../../../store/authStore.js";
import BossSpriteAvatar from "./BossSpriteAvatar.jsx";

const PHASE_PREVIEW = [
  {
    step: "Phase 1",
    title: "Blackjack Truqué",
    tag: "R1.06 Maths",
    desc: "3 manches éclairs contre la main du Doyen 404.",
  },
  {
    step: "Phase 2",
    title: "Audit sous Sabotage",
    tag: "R3.01 IHM",
    desc: "3 duels ergonomiques malgré ses pop-ups pièges.",
  },
  {
    step: "Phase 3",
    title: "Amphi Inondé",
    tag: "R5.A.06 Odyssée",
    desc: "Nage 2D et destruction des 3 Balises Abyssales.",
  },
  {
    step: "Phase 4",
    title: "Soutenance Ultime",
    tag: "Combat 2D Inédit",
    desc: "Esquives, sauts, Super-Tir ECTS et Orbe Parable !",
  },
];

function buildInitialPlayers(user, avatar, withBot) {
  const list = [
    {
      id: "local",
      pseudo: user || "Vous",
      avatar: avatar || "Icon1",
      isHost: true,
      isMe: true,
    },
  ];
  if (withBot) {
    list.push({
      id: "bot_ally_1",
      pseudo: "Coéquipier IA",
      avatar: "Icon7",
      isHost: false,
      isMe: false,
    });
  }
  return list;
}

function SoloSetupPanel({ enableMockAlly, onToggleMock, user, avatar, onStartSolo }) {
  return (
    <div className="text-center space-y-3">
      <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer bg-[#1b2236] px-3 py-1.5 border border-[#475569]">
        <input
          type="checkbox"
          checked={enableMockAlly}
          onChange={(e) => onToggleMock(e.target.checked)}
          className="accent-amber-500"
        />
        <span>🤖 Activer un coéquipier IA de démonstration (test Co-op en local)</span>
      </label>

      <div>
        <button
          type="button"
          onClick={() =>
            onStartSolo({
              mockTeammate: enableMockAlly,
              players: buildInitialPlayers(user, avatar, enableMockAlly),
            })
          }
          className="pixel-btn-rpg-gold w-full sm:w-auto px-8 py-3 text-base"
        >
          ⚔️ ENTRER DANS L&apos;AMPHITHÉÂTRE
        </button>
      </div>
    </div>
  );
}

function CoopRoomSetupPanel({
  roomCode,
  onRoomCodeChange,
  onCreateRoom,
  onJoinRoom,
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <div className="bg-[#1b2236] border-2 border-[#9e7b36]/80 p-4 flex flex-col justify-between gap-3 text-center">
        <div className="space-y-1">
          <span className="text-2xl">👑</span>
          <h3 className="font-vcr text-sm text-amber-200 font-bold">CRÉER UN SALON CO-OP</h3>
          <p className="text-xs text-slate-300">
            Affrontez Le Doyen 404 en équipe (PV du Boss adaptés + réanimation possible).
          </p>
        </div>
        <button
          type="button"
          onClick={onCreateRoom}
          className="pixel-btn-rpg-gold w-full text-xs"
        >
          GÉNÉRER UN SALON
        </button>
      </div>

      <form
        onSubmit={onJoinRoom}
        className="bg-[#1b2236] border-2 border-[#9e7b36]/80 p-4 flex flex-col justify-between gap-3 text-center"
      >
        <div className="space-y-1">
          <span className="text-2xl">🚪</span>
          <h3 className="font-vcr text-sm text-amber-200 font-bold">REJOINDRE UN SALON</h3>
          <p className="text-xs text-slate-300">
            Entrez le code partagé par l&apos;hôte du salon.
          </p>
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            maxLength={8}
            placeholder="EX: DOY42"
            value={roomCode}
            onChange={(e) => onRoomCodeChange(e.target.value.toUpperCase())}
            className="flex-1 text-center py-1.5 px-2 bg-[#121726] border border-[#64748b] font-vcr text-sm text-amber-200 uppercase outline-none"
          />
          <button type="submit" className="pixel-btn-rpg text-xs">
            OK
          </button>
        </div>
      </form>
    </div>
  );
}

export default function BossBriefingAndLobby({
  onStartSolo,
  onStartMulti,
  leaderboardRefreshKey,
  externalSocket = null,
}) {
  const { user, avatar } = useAuthStore();
  const [modeTab, setModeTab] = useState("solo");
  const [enableMockAlly, setEnableMockAlly] = useState(false);

  // Salon Co-op prêt pour le branchement Socket.IO du Pôle Réseau
  const [roomCode, setRoomCode] = useState("");
  const [activeCode, setActiveCode] = useState("");
  const [isInRoom, setIsInRoom] = useState(false);
  const [lobbyPlayers, setLobbyPlayers] = useState([]);

  const handleCreateCoopRoom = () => {
    const code = `DOY${Math.floor(10 + Math.random() * 89)}`;
    setActiveCode(code);
    setIsInRoom(true);
    setLobbyPlayers([
      { id: "local", pseudo: user || "Hôte", avatar: avatar || "Icon1", isHost: true, isMe: true },
      { id: "coop_2", pseudo: "Julie_UI", avatar: "Icon12", isHost: false, isMe: false },
      { id: "coop_3", pseudo: "Lucas_Reseau", avatar: "Icon22", isHost: false, isMe: false },
    ]);
  };

  const handleJoinCoopRoom = (e) => {
    e.preventDefault();
    const cleaned = roomCode.trim().toUpperCase();
    if (!cleaned) return;
    setActiveCode(cleaned);
    setIsInRoom(true);
    setLobbyPlayers([
      { id: "host_1", pseudo: "Chef_Promo", avatar: "Icon18", isHost: true, isMe: false },
      { id: "local", pseudo: user || "Vous", avatar: avatar || "Icon1", isHost: false, isMe: true },
    ]);
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto animate-fade-in">
      <div className="pixel-rpg-panel p-6 space-y-6">
        <div className="text-center border-b border-[#b58c3c]/45 pb-4">
          <span className="font-vcr text-xs uppercase tracking-widest text-amber-300">
            🎓 Épreuve Finale du B.U.T. Informatique
          </span>
          <h1 className="font-alagard text-3xl sm:text-5xl text-amber-200 tracking-wider mt-1">
            Le Doyen 404 — Grand Examen
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 mt-1 font-sans">
            Enchaînez les 4 phases dans le Grand Amphithéâtre pour obtenir votre diplôme officiel !
          </p>
        </div>

        <BossSpriteAvatar
          frameIndex={3}
          quote="Vous croyez mériter le diplôme du B.U.T. ? Prouvez-le face à mes 4 épreuves… et survivez à ma Soutenance Ultime !"
        />

        {/* Aperçu des 4 Phases */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {PHASE_PREVIEW.map((item) => (
            <div
              key={item.step}
              className="bg-[#1b2236] border-2 border-[#9e7b36]/80 p-3 space-y-1"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-vcr text-[11px] text-amber-300 font-bold">
                  {item.step}
                </span>
                <span className="font-vcr text-[10px] px-1.5 py-0.5 bg-[#2a3450] text-slate-200 border border-[#475569]">
                  {item.tag}
                </span>
              </div>
              <h2 className="font-bold text-sm text-white">{item.title}</h2>
              <p className="text-xs text-slate-300 leading-snug">{item.desc}</p>
            </div>
          ))}
        </div>

        {/* Choix Solo / Multijoueur Co-op */}
        <div className="pt-2 border-t border-[#b58c3c]/45 space-y-4">
          <div className="flex justify-center gap-2">
            <button
              type="button"
              onClick={() => setModeTab("solo")}
              className={`pixel-tab-rpg ${modeTab === "solo" ? "active" : ""}`}
            >
              <span>👤</span>
              <span>MODE SOLO</span>
            </button>
            <button
              type="button"
              onClick={() => setModeTab("multi")}
              className={`pixel-tab-rpg ${modeTab === "multi" ? "active" : ""}`}
            >
              <span>👥</span>
              <span>CO-OP MULTIJOUEUR (2–4 J)</span>
            </button>
          </div>

          {modeTab === "solo" && (
            <SoloSetupPanel
              enableMockAlly={enableMockAlly}
              onToggleMock={setEnableMockAlly}
              user={user}
              avatar={avatar}
              onStartSolo={onStartSolo}
            />
          )}

          {modeTab === "multi" && !isInRoom && (
            <CoopRoomSetupPanel
              roomCode={roomCode}
              onRoomCodeChange={setRoomCode}
              onCreateRoom={handleCreateCoopRoom}
              onJoinRoom={handleJoinCoopRoom}
            />
          )}

          {modeTab === "multi" && isInRoom && (
            <div className="bg-[#1b2236] border-2 border-[#d4a74a] p-4 space-y-4">
              <div className="flex items-center justify-between border-b border-[#b58c3c]/40 pb-2">
                <div>
                  <span className="font-vcr text-[11px] text-slate-300 uppercase">Code Salon</span>
                  <p className="font-vcr text-lg text-amber-200 font-bold tracking-widest">
                    {activeCode}
                  </p>
                </div>
                <span className="font-vcr text-xs px-2.5 py-1 bg-[#2b2214] border border-[#d4a74a] text-amber-200">
                  {lobbyPlayers.length} / 4 Étudiants
                </span>
              </div>

              <div className="space-y-2">
                {lobbyPlayers.map((p) => (
                  <div
                    key={p.id || p.pseudo}
                    className="flex items-center justify-between bg-[#141a2b] border border-[#475569] px-3 py-2"
                  >
                    <div className="flex items-center gap-2.5">
                      <img
                        src={`/assets/ui/Barre-de-Navigation/Icones_profil/${p.avatar || "Icon1"}.png`}
                        alt={p.pseudo}
                        className="w-8 h-8 pixelated border border-[#d4a74a]"
                      />
                      <div>
                        <p className="text-xs font-bold text-white">
                          {p.pseudo} {p.isMe ? "(Vous)" : ""}
                        </p>
                        <p className="text-[11px] text-slate-300">
                          {p.isHost ? "👑 Hôte du salon" : "Coéquipier prêt"}
                        </p>
                      </div>
                    </div>
                    <span className="font-vcr text-[11px] text-emerald-300">PRÊT</span>
                  </div>
                ))}
              </div>

              <p className="text-[11px] text-slate-300 font-mono bg-[#131826] px-2.5 py-1.5 border border-[#33415c]">
                {externalSocket
                  ? "🌐 Socket.IO connecté au salon réseau."
                  : "ℹ️ Mode salon prêt pour Socket.IO — utilise des coéquipiers de démonstration en local."}
              </p>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setIsInRoom(false)}
                  className="pixel-btn-rpg text-xs"
                >
                  Quitter le salon
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onStartMulti({
                      sessionId: activeCode,
                      players: lobbyPlayers,
                      mockTeammate: true,
                    })
                  }
                  className="pixel-btn-rpg-gold flex-1 text-sm"
                >
                  ⚔️ LANCER L&apos;EXAMEN CO-OP !
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <Leaderboard
        gameId="boss-final"
        title="Classement Mondial — Boss Final (Le Doyen 404)"
        compact
        refreshKey={leaderboardRefreshKey}
      />
    </div>
  );
}
