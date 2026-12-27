import { useState } from 'react';
import { Link, useParams } from 'react-router';
import MatchSections from '../components/MatchSections';
import HomeNavbar from '../components/HomeNavbar';
import { CardBackArt, CardFrontBallArt } from '../components/MatchCentreCardArt';
import homeHeroBg from '../assets/home-hero-bg.jpg';
import homeBatter from '../assets/home-batter.jpg';
import { aiApi } from '../services/aiApi';
import { ScoreHero, ScoreDetails } from '../components/Scoreboard';
import BallFeed from '../components/BallFeed';
import MatchPredictions, { Rankings } from '../components/MatchPredictions';
import MatchChat from '../components/MatchChat';
import MatchAI, { InningsRecaps } from '../components/MatchAI';
import WicketAlerts from '../components/WicketAlerts';
import { useLiveMatch } from '../hooks/useLiveMatch';
import { matchApi, useBallsQuery, useScoreboardQuery } from '../services/matchApi';

export function Home() {
  return (
    <div className="home-stage home-landing">
      <img src={homeHeroBg} alt="" aria-hidden="true" className="home-stage-bg" />
      <img src={homeBatter} alt="" aria-hidden="true" className="home-stage-batter" />
      <div aria-hidden="true" className="home-stage-overlay" />

      <HomeNavbar />

      <main className="home-landing-main relative z-20 flex flex-1 items-center justify-center px-3 pt-4 pb-24 sm:px-6 md:py-8">
        <section className="home-hero-card" aria-labelledby="match-centre-heading">
          {/* Layer 1: green pitch mound, wooden stumps & flying glowing bails */}
          <CardBackArt />

          {/* Layer 2: kicker + bold title + bottom-aligned CTA */}
          <div className="home-landing-card-content relative z-10 flex min-h-[300px] flex-col justify-between p-6 sm:min-h-[365px] sm:p-9">
            <p className="inline-flex w-fit items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-[#eefce5] drop-shadow-[0_1px_6px_rgba(0,0,0,0.5)] sm:text-xs">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
                <path d="M4.5 19.5 14 10" stroke="#f7cb74" strokeWidth="2.6" strokeLinecap="round" />
                <path d="M12.5 8.5 16.5 4.5a1.6 1.6 0 0 1 2.3 0l.7.7a1.6 1.6 0 0 1 0 2.3l-4 4Z" fill="#f7cb74" />
                <path d="M19.5 19.5 11 11" stroke="#e2f2d8" strokeWidth="2.2" strokeLinecap="round" opacity="0.9" />
              </svg>
              <span>Krikbuzz Live</span>
            </p>

            <h1
              id="match-centre-heading"
              className="mt-5 mb-auto text-center font-extrabold leading-[0.98] tracking-[-0.035em] text-white drop-shadow-[0_6px_26px_rgba(0,0,0,0.5)] sm:mt-7"
              style={{ fontSize: 'clamp(2.4rem, 6vw, 4.3rem)' }}
            >
              Match centre
            </h1>

            <div className="flex items-center justify-end">
              <Link to="/matches/demo" className="home-demo-btn relative z-30">
                <span>Try demo</span>
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="9.5" />
                  <path d="M8.5 12h7m-3-3 3 3-3 3" />
                </svg>
              </Link>
            </div>
          </div>

          {/* Layer 3: glossy 3D cricket ball & motion trails in foreground */}
          <CardFrontBallArt />
        </section>
      </main>
    </div>
  );
}

export function Leaderboard() {
  const [scope, setScope] = useState<'global' | 'demo'>('global');
  const demo = matchApi.useDemoMatchesQuery(undefined, { skip: scope !== 'demo', refetchOnMountOrArgChange: 30 });
  const demoLiveId = demo.currentData?.matches.find(match => match.status === 'LIVE')?._id
    ?? demo.currentData?.matches[0]?._id;

  const scopeControl = (
    <div className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-black/25 p-1" role="tablist" aria-label="Leaderboard scope">
      <button
        type="button"
        role="tab"
        aria-selected={scope === 'global'}
        onClick={() => setScope('global')}
        className={'glass-lb-tab ' + (scope === 'global' ? 'glass-lb-tab-active' : '')}
      >
        All Time
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={scope === 'demo'}
        onClick={() => setScope('demo')}
        className={'glass-lb-tab ' + (scope === 'demo' ? 'glass-lb-tab-active' : '')}
      >
        Demo
      </button>
    </div>
  );

  return (
    <div className="home-stage">
      <img src={homeHeroBg} alt="" aria-hidden="true" className="home-stage-bg" />
      <div aria-hidden="true" className="glass-lb-overlay" />

      <HomeNavbar />

      <main className="relative z-20 mx-auto w-full max-w-[1060px] px-3 pt-3 pb-24 sm:px-6 sm:pt-4 md:pb-12">
        <Rankings
          key={scope === 'demo' ? demoLiveId ?? 'demo-loading' : 'global'}
          id={scope === 'demo' ? demoLiveId : undefined}
          live
          glass
          scopeControl={scopeControl}
        />
      </main>
    </div>
  );
}

export function Matches() {
  return (
    <div className="home-stage">
      <img src={homeHeroBg} alt="" aria-hidden="true" className="home-stage-bg" />
      <div aria-hidden="true" className="glass-matches-overlay" />

      <HomeNavbar />

      <main className="relative z-20 mx-auto w-full max-w-[1380px] flex-1 px-3 pt-4 pb-24 sm:px-6 sm:pt-6 md:pb-12">
        <MatchSections />
      </main>
    </div>
  );
}

export function MatchCentre() {
  const { id = '' } = useParams();
  return (
    <div className="home-stage">
      <img src={homeHeroBg} alt="" aria-hidden="true" className="home-stage-bg" />
      <div aria-hidden="true" className="glass-matches-overlay" />
      <HomeNavbar />
      <main className="relative z-20 mx-auto w-full max-w-[1380px] flex-1 px-3 pt-4 pb-24 sm:px-6 sm:pt-6 md:pb-16">
        {id === 'demo' ? <LiveDemo /> : <MatchView key={id} id={id} />}
      </main>
    </div>
  );
}

function LiveDemo() {
  const { currentData, isError } = matchApi.useDemoMatchesQuery(undefined, {
    pollingInterval: 30000, skipPollingIfUnfocused: true, refetchOnFocus: true, refetchOnReconnect: true,
  });
  const live = currentData?.matches.find(match => match.status === 'LIVE');
  // Reset the socket, feed cursor and fan controls together when the alias moves.
  if (live) return <MatchView key={live._id} id={live._id} />;
  return (
    <div role="status" className="glass-panel mx-auto mt-10 max-w-md py-10 text-center text-sm font-medium text-slate-200">
      {isError ? 'Couldn’t load the demo. Retrying…' : 'Waiting for the live match…'}
    </div>
  );
}

type MatchTab = 'overview' | 'predictions' | 'chat' | 'ai' | 'recap' | 'leaderboard';

const matchTabs: { id: MatchTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'predictions', label: 'Predictions' },
  { id: 'chat', label: 'Chat' },
  { id: 'ai', label: 'AI Insights' },
  { id: 'recap', label: 'Innings Recap' },
  { id: 'leaderboard', label: 'Leaderboard' },
];

function MatchView({ id }: { id: string }) {
  const [tab, setTab] = useState<MatchTab>('overview');
  const [voiceCommentary, setVoiceCommentary] = useState(false);
  const speechSupported = typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
  const { currentData, error, refetch, isFetching } = useScoreboardQuery(id, {
    refetchOnMountOrArgChange: 1,
  });
  const history = useBallsQuery(id, { refetchOnMountOrArgChange: true });
  const missing = error && 'status' in error && error.status === 404;
  const active = !missing && history.currentData;
  const { connection, chat, commentary } = useLiveMatch(id, history.currentData?.balls.at(-1)?.seq ?? 0,
    active ? currentData?.match._id : undefined);
  const completed = aiApi.useInningsListQuery({
    id: currentData?.match._id ?? '', stage: currentData?.match.currentInnings + '-' + currentData?.innings?.status,
  }, { skip: !currentData || currentData.match.currentInnings < 2 });
  const refreshing = isFetching || history.isFetching;

  return (
    <section className="match-centre space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <Link to="/matches" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-200/85 transition hover:text-white">
          <span aria-hidden="true">←</span>
          <span className="underline underline-offset-4">All matches</span>
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          {currentData && !missing && (
            <WicketAlerts
              compact
              matchId={currentData.match.publicId || currentData.match._id}
              completed={currentData.match.status === 'COMPLETED'}
            />
          )}
          {connection && (
            <p role="status" className="inline-flex items-center gap-2 text-xs font-semibold text-slate-200">
              <span
                aria-hidden="true"
                className={'size-2 rounded-full ' + (connection === 'Connected' ? 'bg-[#22c55e] shadow-[0_0_8px_#22c55e]' : 'bg-amber-400')}
              />
              {connection}
            </p>
          )}
          <button
            type="button"
            className="glass-refresh-btn"
            disabled={refreshing}
            onClick={() => { refetch(); history.refetch(); }}
          >
            <svg className={'size-3.5 ' + (refreshing ? 'animate-spin' : '')} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M20 12a8 8 0 1 1-2.3-5.6L20 8.5" />
              <path d="M20 4v4.5h-4.5" />
            </svg>
            <span>{refreshing ? 'Refreshing…' : error || history.isError ? 'Retry' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-2xl border border-rose-400/35 bg-rose-500/15 px-5 py-4 text-sm font-medium text-rose-100">
          {missing ? 'Match not found.' : 'Couldn’t load the latest scoreboard.'}
        </div>
      )}

      {!currentData && isFetching && (
        <div role="status" className="glass-panel py-12 text-center text-sm font-medium text-slate-200">
          Loading scoreboard…
        </div>
      )}

      {currentData && !missing && <>
        <ScoreHero board={currentData} completed={completed.currentData} />

        {/* Feature Section Tabs + Enable Commentary Toggle */}
        <div className="flex flex-col gap-2.5 border-b border-white/12 pb-2 sm:flex-row sm:items-center sm:justify-between sm:pb-1">
          <nav
            aria-label="Match sections"
            role="tablist"
            className="no-scrollbar flex flex-nowrap items-center gap-1 overflow-x-auto sm:gap-2"
          >
            {matchTabs.map(item => {
              const selected = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setTab(item.id)}
                  className={
                    'relative shrink-0 whitespace-nowrap px-3 py-2.5 text-xs font-semibold transition sm:text-sm ' +
                    (selected
                      ? 'text-white after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:bg-[#34d399]'
                      : 'text-slate-300/75 hover:text-white')
                  }
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {speechSupported && (
            <button
              type="button"
              aria-pressed={voiceCommentary}
              onClick={() => setVoiceCommentary(v => !v)}
              className={
                'inline-flex min-h-9 w-fit shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ' +
                (voiceCommentary
                  ? 'border-[#34d399] bg-emerald-500/25 text-white shadow-[0_0_16px_rgba(52,211,153,0.25)]'
                  : 'border-emerald-400/35 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/22')
              }
            >
              <span aria-hidden="true">{voiceCommentary ? '🔊' : '🎙'}</span>
              <span>{voiceCommentary ? 'Commentary On' : 'Enable Commentary'}</span>
            </button>
          )}
        </div>

        {/* Tabbed Feature Content */}
        {tab === 'overview' && (
          <div className="match-columns">
            <div className="score-details min-w-0 space-y-5">
              <div id="scorecard" className="space-y-5"><ScoreDetails board={currentData} balls={history.currentData?.balls} /></div>
            </div>
            <aside className="min-w-0 space-y-5">
              <BallFeed
                key={'feed:' + id}
                id={currentData.match._id}
                ref={commentary}
                balls={history.currentData?.balls}
                failed={history.isError}
                audioEnabled={voiceCommentary}
              />
            </aside>
          </div>
        )}

        {tab === 'predictions' && (
          <div className="mx-auto w-full max-w-3xl">
            {history.currentData ? (
              <MatchPredictions key={'picks:' + id} id={id} board={currentData} balls={history.currentData.balls} showLeaderboard={false} />
            ) : (
              <p role="status" className="glass-panel text-sm text-slate-300">Loading prediction details…</p>
            )}
          </div>
        )}

        {tab === 'chat' && (
          <div className="match-columns">
            <div className="min-w-0">
              <MatchChat key={'chat:' + id} id={currentData.match._id} ref={chat} />
            </div>
          </div>
        )}

        {tab === 'ai' && (
          <div className="mx-auto max-w-3xl">
            <MatchAI key={'ai:' + currentData.match._id} board={currentData} showRecaps={false} />
          </div>
        )}

        {tab === 'recap' && (
          <div className="mx-auto max-w-4xl">
            <InningsRecaps board={currentData} showEmpty />
          </div>
        )}

        {tab === 'leaderboard' && (
          <div className="mx-auto max-w-4xl space-y-4">
            <Rankings
              id={currentData.match._id}
              live={currentData.match.status === 'LIVE'}
              glass
              scopeControl={
                <Link
                  to="/leaderboard"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#4ade80] transition hover:text-[#86efac] hover:underline"
                >
                  <span>See full leaderboard</span>
                  <span aria-hidden="true">→</span>
                </Link>
              }
            />
          </div>
        )}
      </>}
    </section>
  );
}
