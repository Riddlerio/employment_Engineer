import { useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TycoonStage } from './components/TycoonStage';
import { ErrorArena } from './components/ErrorArena';
import { BossArena } from './components/BossArena';
import { TraceTerminal } from './components/TraceTerminal';
import { Leaderboard } from './components/Leaderboard';
import { SeniorReview, SeniorReviewTarget } from './components/SeniorReview';
import { OnboardingScreen } from './components/OnboardingScreen';
import { RepoFirstDrill } from './components/RepoFirstDrill';
import { useGameStore } from './core/gameStore';
import { pingBackendHealth } from './core/apiClient';

function AppShell() {
  const hydrate = useGameStore((s) => s.hydrate);
  const syncOta = useGameStore((s) => s.syncOta);
  const phase = useGameStore((s) => s.phase);
  const onboarded = useGameStore((s) => s.save.onboarded);
  const [reviewTarget, setReviewTarget] = useState<SeniorReviewTarget | null>(null);
  const [showFirstDrill, setShowFirstDrill] = useState(true);

  useEffect(() => {
    hydrate();
    void syncOta();
    // Wake free-tier FastAPI hosting once on boot
    void pingBackendHealth();
  }, [hydrate, syncOta]);

  return (
    <div className="h-[100dvh] bg-[#060913] text-slate-100 flex justify-center overflow-hidden">
      <main className="w-full max-w-[430px] h-[100dvh] bg-[#0B1020] border-x border-slate-800/70 flex flex-col shadow-2xl overflow-hidden">
        {showFirstDrill ? (
          <RepoFirstDrill onEnterTycoon={() => setShowFirstDrill(false)} />
        ) : !onboarded ? (
          <OnboardingScreen />
        ) : (
          <>
            {phase === 'IDLE' && <TycoonStage leaderboardSlot={<Leaderboard />} />}
            {phase === 'ERROR' && <ErrorArena />}
            {phase === 'BOSS' && <BossArena />}
            {phase === 'RESULT' && (
              <TraceTerminal onOpenSeniorReview={(payload) => setReviewTarget(payload)} />
            )}
          </>
        )}
      </main>
      <SeniorReview target={reviewTarget} onClose={() => setReviewTarget(null)} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
