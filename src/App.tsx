import { AcademyProvider, useAcademy } from '@/src/contexts/AcademyContext';
import { ChesterProvider } from '@/src/contexts/ChesterContext';
import { AppShell } from '@/src/components/layout/AppShell';
import { DashboardPage } from '@/src/pages/Dashboard/DashboardPage';
import { AcademyPage } from '@/src/pages/Academy/AcademyPage';
import { PlayChessPage } from '@/src/pages/Play/PlayChessPage';
import { AILabPage } from '@/src/pages/AILab/AILabPage';
import { CoachPage } from '@/src/pages/Coach/CoachPage';
import { GameHistoryPage } from '@/src/pages/History/GameHistoryPage';
import { AchievementsPage } from '@/src/pages/Progress/AchievementsPage';
import { SettingsPage } from '@/src/pages/Settings/SettingsPage';
import { UpcomingModulePage } from '@/src/pages/Upcoming/UpcomingModulePage';
import { VideoLibraryPage } from '@/src/pages/Videos/VideoLibraryPage';
import { GuidedGamesPage } from '@/src/pages/GuidedGames/GuidedGamesPage';
import { TacticalTrainingPage } from '@/src/pages/Puzzles/TacticalTrainingPage';
import { OpeningsExplorerPage } from '@/src/pages/Openings/OpeningsExplorerPage';
import { EncyclopediaPage } from '@/src/pages/Encyclopedia/EncyclopediaPage';
import { ProgressAnalyticsPage } from '@/src/pages/Progress/ProgressAnalyticsPage';

function AcademyRouter() {
  const { ready, route } = useAcademy();

  if (!ready) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-secondary)]">
        <div className="text-center space-y-2">
          <p className="font-display text-2xl font-semibold text-[var(--text-primary)]">Chess Academy</p>
          <p className="text-xs text-[var(--text-muted)]">Preparing your local study…</p>
        </div>
      </div>
    );
  }

  let view = <DashboardPage />;
  switch (route) {
    case 'academy':
      view = <AcademyPage />;
      break;
    case 'guided':
      view = <GuidedGamesPage />;
      break;
    case 'videos':
      view = <VideoLibraryPage />;
      break;
    case 'play':
      view = <PlayChessPage />;
      break;
    case 'lab':
      view = <AILabPage />;
      break;
    case 'puzzles':
      view = <TacticalTrainingPage />;
      break;
    case 'openings':
      view = <OpeningsExplorerPage />;
      break;
    case 'encyclopedia':
      view = <EncyclopediaPage />;
      break;
    case 'coach':
      view = <CoachPage />;
      break;
    case 'progress':
      view = <ProgressAnalyticsPage />;
      break;
    case 'achievements':
      view = <AchievementsPage />;
      break;
    case 'history':
      view = <GameHistoryPage />;
      break;
    case 'settings':
      view = <SettingsPage />;
      break;
    case 'dashboard':
    default:
      view = <DashboardPage />;
      break;
  }

  return <AppShell>{view}</AppShell>;
}

export default function App() {
  return (
    <AcademyProvider>
      <ChesterProvider>
        <AcademyRouter />
      </ChesterProvider>
    </AcademyProvider>
  );
}
