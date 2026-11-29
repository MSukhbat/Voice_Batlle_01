import TankGame from "./pages/TankGame";
import TankArenaMultiplayer from "./pages/TankArenaMultiplayer";
import Home from "./pages/Home";
import VoiceQuiz from "./pages/VoiceQuiz";
import Game from "./pages/Game";

function App() {
  const path = window.location.pathname;

  if (path.startsWith("/quiz")) return <VoiceQuiz />;

  if (path.startsWith("/tank/online")) return <TankArenaMultiplayer />;

  if (path.startsWith("/tank")) return <TankGame />;

  if (path.startsWith("/game/")) {
    return <Game />;
  }

  return <Home />;
}

export default App;
