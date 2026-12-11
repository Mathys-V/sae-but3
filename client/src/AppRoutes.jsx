import { Navigate, Route, Routes } from "react-router-dom";
import SiteLayout from "./layouts/SiteLayout.jsx";
import ConnexionMCJV from "./pages/ConnexionMCJV.jsx";
import EvilLayout from "./layouts/EvilLayout.jsx";
import EvilDashboard from "./pages/EvilDashboard.jsx";
import EvilGames from "./pages/EvilGames.jsx";
import NotFoundPage from "./pages/NotFoundPage.jsx";
import MiniGameTuto from "./pages/MiniGameTuto.jsx";
import EvilSettings from "./pages/EvilSettings.jsx";
import PlayerProfilePage from "./pages/PlayerProfilePage.jsx";
import QuestionnairePage from "./pages/QuestionnairePage.jsx";
import DivingGame from "./pages/DivingGame.jsx";
import CasinoGame from "./pages/CasinoGame.jsx";
import EvilAdminPanel from "./pages/EvilAdminPanel.jsx";
import CasinoIntro from "./pages/CasinoIntro.jsx";
import BlackjackGame from "./pages/BlackjackGame.jsx";
import IhmClashGame from "./pages/IhmClashGame.jsx";
import FinalBossGame from "./pages/FinalBossGame.jsx";
import SuccessPage from "./pages/SuccessPage.jsx";
import MultiplayerPage from "./pages/MultiplayerPage.jsx";
import SalonPage from "./pages/SalonPage.jsx";
import MobileBlocker from "./components/MobileBlocker.jsx";
import "./App.css";

function AppRoutes() {
  return (
    <MobileBlocker>
      <Routes>
      <Route element={<SiteLayout />}>
        <Route index element={<Navigate to="/connexionMCJV" replace />} />
        <Route path="connexionMCJV" element={<ConnexionMCJV />} />
      </Route>

      <Route element={<EvilLayout />}>
        <Route path="evil" element={<EvilDashboard />} />
        <Route path="evil/jeux" element={<EvilGames />} />
        <Route path="evil/succes" element={<SuccessPage />} />
        <Route path="evil/profil" element={<PlayerProfilePage />} />
        <Route
          path="evil/profil/questionnaire"
          element={<QuestionnairePage />}
        />
        <Route path="evil/jeux/tutoriel" element={<MiniGameTuto />} />
        <Route path="evil/jeux/plongee" element={<DivingGame />} />
        <Route path="evil/jeux/ihm-clash" element={<IhmClashGame />} />
        <Route path="evil/jeux/boss-final" element={<FinalBossGame />} />
        <Route path="casino" element={<CasinoIntro />} />
        <Route path="machine" element={<CasinoGame />} />
        <Route path="blackjack" element={<BlackjackGame />} />
        <Route path="evil/jeux/casino" element={<Navigate to="/casino" replace />} />
        <Route path="evil/parametres" element={<EvilSettings />} />
        <Route path="evil/admin" element={<EvilAdminPanel />} />
        <Route path="multijoueur" element={<MultiplayerPage />} />
        <Route path="salon" element={<SalonPage />} />
      </Route>

      <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </MobileBlocker>
  );
}

export default AppRoutes;
