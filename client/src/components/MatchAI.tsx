import { useEffect, useRef, useState } from 'react';
import { aiApi } from '../services/aiApi';
import { askError } from '../services/matchAI';
import VoiceControls from './VoiceControls';
import type { Scoreboard } from '../services/matchApi';

function Recap({ id, innings, team }: { id: string; innings: number; team: string }) {
  const { currentData, isFetching, isError, error, refetch } = aiApi.useSummaryQuery(
    { id, innings }, { refetchOnMountOrArgChange: true },
  );
  const missing = error && 'status' in error && error.status === 404;
  const recap = currentData?.status === 'completed' ? currentData : currentData?.recap;
  useEffect(() => {
    if (currentData?.status !== 'pending' || recap || isError) return;
    const timer = window.setTimeout(refetch, 31000);
    return () => window.clearTimeout(timer);
  }, [currentData, recap, isError, refetch]);
  return (
    <article className="min-w-0 space-y-2.5 rounded-xl border border-white/12 bg-white/5 p-4 wrap-anywhere">
      <h3 className="text-sm font-bold text-white">
        Innings {innings} · {team} · {currentData?.status === 'completed' ? 'AI summary' : 'Scorecard recap'}
      </h3>
      {recap ? <>
        <p className="text-xs leading-relaxed text-slate-200/90">{recap.summary}</p>
        <ul className="list-disc space-y-1.5 pl-5 text-xs text-slate-300">
          {recap.highlights.map(line => <li key={line}>{line}</li>)}
        </ul>
      </> : <>
        <p role="status" className="text-xs text-slate-300/80">
          {isFetching ? 'Loading summary…' : missing ? 'No summary available for this innings.'
            : isError ? 'Couldn’t load the summary.' : currentData?.status === 'failed'
              ? 'Summary generation failed.' : 'Preparing the innings summary…'}
        </p>
        <button className="glass-secondary-btn" disabled={isFetching} onClick={() => refetch()}>Refresh summary</button>
      </>}
    </article>
  );
}

export function InningsRecaps({ board: { match, innings }, showEmpty = false }: {
  board: Scoreboard;
  showEmpty?: boolean;
}) {
  const id = match._id;
  const summaries = aiApi.useInningsListQuery({
    id, stage: match.currentInnings + '-' + innings?.status,
  }, { skip: match.currentInnings < 2 && innings?.status !== 'COMPLETED' });

  const hasContent = summaries.isLoading || summaries.isError || !!summaries.currentData?.length;
  if (!hasContent && !showEmpty) return null;

  return (
    <section className="glass-panel space-y-4" aria-labelledby="recaps-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="recaps-heading" className="text-base font-extrabold tracking-tight text-white">
            Innings recaps
          </h2>
          <p className="mt-0.5 text-xs text-slate-300/75">
            AI-generated summaries and key highlights for completed innings.
          </p>
        </div>
      </div>
      {summaries.isLoading && <p role="status" className="text-xs text-slate-300">Checking completed innings…</p>}
      {summaries.isError && <button className="glass-secondary-btn" onClick={() => summaries.refetch()}>Retry innings list</button>}
      {summaries.currentData?.length ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {summaries.currentData.map(row => (
            <Recap key={row.inningsNumber} id={id} innings={row.inningsNumber} team={match[row.battingTeam].name} />
          ))}
        </div>
      ) : !summaries.isLoading && !summaries.isError && showEmpty ? (
        <div className="rounded-xl border border-white/10 bg-white/4 px-5 py-10 text-center">
          <p className="text-sm font-semibold text-white">No completed innings yet</p>
          <p className="mt-1 text-xs text-slate-300/75">
            Innings recaps and highlights will appear automatically as soon as an innings concludes.
          </p>
        </div>
      ) : null}
    </section>
  );
}

export default function MatchAI({ board, showRecaps = true }: { board: Scoreboard; showRecaps?: boolean }) {
  const { match, innings } = board;
  const id = match._id;
  const [question, setQuestion] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const sending = useRef(false);
  const [ask, result] = aiApi.useAskMutation();
  const answered = result.data ? result.originalArgs?.question : undefined;
  const suggestions = ['Where is the match being played?'];
  if (innings?.status === 'IN_PROGRESS' && innings.striker && innings.nonStriker) {
    suggestions.push('Who is batting right now?');
  }
  if (innings?.legalBalls) suggestions.push('What is the current run rate?', 'Who scored the most runs?');

  return (
    <div className="space-y-4">
      <section className="glass-panel space-y-4" aria-labelledby="ask-heading">
        <div>
          <h2 id="ask-heading" className="text-base font-extrabold tracking-tight text-white">Ask the Match</h2>
          <p className="mt-0.5 text-xs text-slate-300/75">AI Cricket Assistant</p>
        </div>
        <form className="space-y-3" onSubmit={async event => {
          event.preventDefault();
          if (sending.current || !question.trim()) return;
          sending.current = true;
          try {
            const response = await ask({ id, question: question.trim() });
            if (response.data) setQuestion(draft => draft === question ? '' : draft);
          } finally {
            sending.current = false;
          }
        }}>
          <div className="flex flex-wrap gap-2">
            {suggestions.filter(text => text !== answered).map(text => (
              <button
                key={text}
                type="button"
                className="glass-chip-btn"
                onClick={() => { setQuestion(text); input.current?.focus(); }}
              >
                {text}
              </button>
            ))}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <label className="sr-only" htmlFor="question">Question about this match</label>
            <input
              className="glass-input flex-1"
              ref={input}
              id="question"
              required
              maxLength={400}
              placeholder="Ask about the score or players…"
              value={question}
              onChange={event => setQuestion(event.target.value)}
            />
            <button className="glass-primary-btn shrink-0" disabled={!question.trim() || result.isLoading}>
              {result.isLoading ? 'Asking…' : 'Ask'}
            </button>
          </div>
        </form>
        <VoiceControls answer={result.data?.answer} fill={text => {
          setQuestion(text);
          input.current?.focus();
        }} />
        <div aria-live="polite" className="space-y-1.5 text-sm wrap-anywhere">
          {answered && <p className="text-slate-300"><strong className="text-white">You · </strong>{answered}</p>}
          {result.data && (
            <p className="rounded-xl border border-emerald-400/25 bg-emerald-500/12 p-3 text-emerald-50">
              <strong className="text-[#34d399]">Answer · </strong>{result.data.answer}
            </p>
          )}
          {result.error && <p role="alert" className="text-xs text-rose-200">{askError(result.error)}</p>}
        </div>
      </section>
      {showRecaps && <InningsRecaps board={board} />}
    </div>
  );
}
